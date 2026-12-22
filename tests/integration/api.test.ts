// Every route handler, called with real requests against a throw-away database: sign-in, foreign sites, foreign accounts, uploads, export.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { registerAccount } from "@/lib/auth/register";
import { asAdmin } from "../support/users";

vi.mock("next/headers", async () => (await import("../support/request")).nextHeaders);
const { BASE, call, invitation, mediaOf, ORIGIN, PASSWORD, photo, route, routes, signIn, upload } = await import("../support/http");
const { auth } = await import("@/lib/auth/auth");
const writes = routes.flatMap((r) => Object.entries(r.methods).filter(([m]) => m !== "GET").map(([method, handler]) => ({ ...r, method, handler })));

const people = { a: { email: "a@api.test", password: "correct horse battery" }, b: { email: "b@api.test", password: "staple battery horse" } };
const cookies: Record<string, string> = {};

beforeAll(async () => {
  expect((await registerAccount({ admission: { kind: "setup", code: process.env.SETUP_TOKEN! }, name: "A", ...people.a })).ok).toBe(true);
  expect((await registerAccount({ admission: { kind: "invitation", token: await invitation() }, name: "B", ...people.b })).ok).toBe(true);
  cookies.a = await signIn(people.a);
  cookies.b = await signIn(people.b);
});

describe("every route", () => {
  it("finds all route handlers", () => {
    expect(routes.length).toBeGreaterThanOrEqual(15);
    expect(writes.length).toBeGreaterThanOrEqual(13);
  });

  it("refuses writes from another site or without an Origin before it reads anything", async () => {
    for (const w of writes) for (const origin of ["https://evil.example", null]) {
      const response = await call(w.handler, w.url, { method: w.method, origin, cookie: cookies.a, body: "{}" });
      expect(response.status, `${w.method} ${w.file} from ${origin}`).toBe(403);
    }
  });

  it("refuses writes without a session", async () => {
    for (const w of writes) {
      const response = await call(w.handler, w.url, { method: w.method, body: "{}" });
      expect(response.status, `${w.method} ${w.file}`).toBe(401);
    }
  });

  it("refuses a session that was signed out", async () => {
    const cookie = await signIn(people.a);
    await auth().handler(new Request(`${BASE}/api/auth/sign-out`, { method: "POST", headers: { origin: ORIGIN, cookie } }));
    expect((await call(route("export/route.ts"), `${BASE}/api/export`, { cookie })).status).toBe(401);
  });

  it("answers the health check without data", async () => {
    const response = await call(route("health/route.ts"), `${BASE}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });
});

describe("accounts", () => {
  it("opens the setup code once and refuses a public sign-up", async () => {
    const again = await registerAccount({ admission: { kind: "setup", code: process.env.SETUP_TOKEN! }, name: "C", email: "c@api.test", password: PASSWORD });
    expect(again).toEqual({ ok: false, error: "not_admitted" });
    const open = await auth().handler(new Request(`${BASE}/api/auth/sign-up/email`, {
      method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ name: "x", email: "x@api.test", password: PASSWORD }),
    }));
    expect(open.ok).toBe(false);
    expect(await asAdmin(async (c) => (await c.query(`SELECT count(*)::int AS n FROM auth."user" WHERE email IN ('c@api.test', 'x@api.test')`)).rows[0].n)).toBe(0);
  });

  it("creates exactly one account when the same invitation is used twice at once", async () => {
    const token = await invitation();
    const results = await Promise.all(["d1", "d2"].map((n) => registerAccount({ admission: { kind: "invitation", token }, name: n, email: `${n}@api.test`, password: PASSWORD })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("refuses expired and revoked invitations", async () => {
    for (const token of [await invitation("now() - interval '1 minute'"), await invitation(undefined, true)]) {
      expect(await registerAccount({ admission: { kind: "invitation", token }, name: "E", email: `${randomUUID()}@api.test`, password: PASSWORD })).toEqual({ ok: false, error: "not_admitted" });
    }
  });
});

describe("photos and data of one account stay with it", () => {
  let itemA = "";
  let mediaA = "";
  beforeAll(async () => {
    const response = await upload(cookies.a, await photo());
    expect(response.status).toBe(200);
    itemA = (await response.json()).itemId;
    mediaA = await mediaOf(itemA);
  });

  it("serves a photo to its owner only, with the same answer for foreign and missing ones", async () => {
    const get = (cookie?: string, id = mediaA) => call(route("media/[id]/route.ts"), `${BASE}/api/media/${id}?variant=card`, { cookie });
    const own = await get(cookies.a);
    expect(own.status).toBe(200);
    expect(own.headers.get("cache-control")).toBe("private, no-store");
    expect((await own.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    for (const [cookie, id] of [[cookies.b, mediaA], [undefined, mediaA], [cookies.a, randomUUID()], [cookies.a, "..%2F..%2Fetc%2Fpasswd"]] as const) {
      expect((await get(cookie, id)).status, `${cookie ? "signed in" : "anonymous"} ${id}`).toBe(404);
    }
  });

  it("exports only own rows and never the API key", async () => {
    await asAdmin((c) => c.query("UPDATE app.items SET name = 'Mantel von A' WHERE id = $1", [itemA]));
    const ofB = await (await call(route("export/route.ts"), `${BASE}/api/export`, { cookie: cookies.b })).text();
    const ofA = await (await call(route("export/route.ts"), `${BASE}/api/export`, { cookie: cookies.a })).text();
    expect(ofA).toContain("Mantel von A");
    expect(ofB).not.toContain("Mantel von A");
    expect(ofB).not.toContain(itemA);
    expect(ofA).not.toMatch(/ciphertext|api_?key/i);
    expect((await call(route("export/route.ts"), `${BASE}/api/export`)).status).toBe(401);
  });

  it("refuses oversized, unsized and broken uploads and keeps nothing of them", async () => {
    const count = () => asAdmin(async (c) => (await c.query("SELECT (SELECT count(*) FROM app.items)::int + (SELECT count(*) FROM app.media)::int AS n")).rows[0].n as number);
    const before = await count();
    const items = route("items/route.ts", "POST");
    expect((await call(items, `${BASE}/api/items`, { method: "POST", cookie: cookies.a, headers: { "content-length": String(20 * 1024 * 1024) }, body: "x" })).status).toBe(413);
    expect((await call(items, `${BASE}/api/items`, { method: "POST", cookie: cookies.a, headers: { "content-length": "0" }, body: "" })).status).toBe(411);
    expect((await upload(cookies.a, "this is no picture")).status).toBe(422);
    expect(await count()).toBe(before);
  });

  it("stores a repeated upload with the same key once", async () => {
    const key = randomUUID();
    const picture = await photo(1);
    const [one, two] = await Promise.all([upload(cookies.a, picture, { uploadKey: key }), upload(cookies.a, picture, { uploadKey: key })]);
    expect([one.status, two.status]).toEqual([200, 200]);
    expect((await one.json()).itemId).toBe((await two.json()).itemId);
  });
});
