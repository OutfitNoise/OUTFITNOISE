// Real requests against the route handlers and Better Auth. The test file mocks next/headers with ./request.
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import path from "node:path";
import { expect } from "vitest";
import { createWardrobe } from "@/demo/wardrobe";
import { renderPhoto } from "@/demo/render";
import { auth } from "@/lib/auth/auth";
import { hashToken, newToken, registerAccount } from "@/lib/auth/register";
import { current } from "./request";
import { asAdmin } from "./users";

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Route = { file: string; url: string; methods: Record<string, Handler> };

export const BASE = process.env.BETTER_AUTH_URL!;
export const ORIGIN = new URL(BASE).origin;
const ID = "00000000-0000-4000-8000-000000000001";
export const PASSWORD = "correct horse battery staple"; // words, so that the secret scan does not take it for a key
export const routes: Route[] = [];
for (const file of readdirSync("app/api", { recursive: true, encoding: "utf8" }).filter((f) => /route\.ts$/.test(f)).map((f) => f.replaceAll("\\", "/"))) {
  if (file.startsWith("auth/")) continue;
  const handlers = (await import(/* @vite-ignore */ path.resolve("app/api", file))) as Record<string, Handler>;
  const methods = Object.fromEntries(["GET", "POST", "PUT", "PATCH", "DELETE"].filter((m) => typeof handlers[m] === "function").map((m) => [m, handlers[m]]));
  routes.push({ file, url: `${BASE}/api/${path.posix.dirname(file).replaceAll("[id]", ID)}`, methods });
}
export const route = (file: string, method = "GET") => routes.find((r) => r.file === file)!.methods[method];

export async function call(handler: Handler, url: string, init: Omit<RequestInit, "body"> & { body?: string | FormData; cookie?: string; origin?: string | null } = {}) {
  const headers = new Headers(init.headers);
  if (init.origin !== null) headers.set("origin", init.origin ?? ORIGIN);
  if (init.cookie) headers.set("cookie", init.cookie);
  if (!headers.has("accept-language")) headers.set("accept-language", "de");
  let body: Buffer | undefined;
  if (init.body instanceof FormData) {
    const encoded = new Response(init.body);
    headers.set("content-type", encoded.headers.get("content-type")!);
    body = Buffer.from(await encoded.arrayBuffer());
  } else if (init.body !== undefined) body = Buffer.from(init.body);
  if (body && !headers.has("content-length")) headers.set("content-length", String(body.length));
  const request = new Request(url, { method: init.method ?? "GET", headers, body: body ? new Uint8Array(body) : undefined });
  current.headers = request.headers;
  return handler(request, { params: Promise.resolve({ id: new URL(url).pathname.split("/")[3] ?? ID }) });
}

export async function invitation(expires = "now() + interval '1 day'", revoked = false) {
  const token = newToken();
  await asAdmin((c) => c.query(`INSERT INTO auth.invitation (token_hash, expires_at, revoked_at) VALUES ($1, ${expires}, ${revoked ? "now()" : "NULL"})`, [hashToken(token)]));
  return token;
}
/** From a new address each time, so that the sign-in limit counts only where a test wants it. */
export async function signIn(who: { email: string; password: string }) {
  const response = await auth().handler(new Request(`${BASE}/api/auth/sign-in/email`, {
    method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": `2001:db8:${randomUUID().slice(0, 4)}:${randomUUID().slice(0, 4)}::1` }, body: JSON.stringify(who),
  }));
  expect(response.status).toBe(200);
  return response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}
export const photo = async (index = 0) => renderPhoto(createWardrobe(20, 3)[index]);
export async function upload(cookie: string, picture: Buffer | string, extra: Record<string, string> = {}) {
  const form = new FormData();
  form.set("uploadKey", extra.uploadKey ?? randomUUID());
  form.set("category", "top");
  form.set("photo", new Blob([typeof picture === "string" ? picture : new Uint8Array(picture)], { type: "image/jpeg" }), "photo.jpg");
  return call(route("items/route.ts", "POST"), `${BASE}/api/items`, { method: "POST", cookie, body: form });
}
export const mediaOf = (itemId: string) => asAdmin(async (c) => (await c.query("SELECT id FROM app.media WHERE item_id = $1", [itemId])).rows[0].id as string);

/** A new member with a session. */
export async function member(name: string) {
  const who = { email: `${name}-${randomUUID()}@api.test`, password: PASSWORD };
  const created = await registerAccount({ admission: { kind: "invitation", token: await invitation() }, name, ...who });
  if (!created.ok) throw new Error(created.error);
  return { ...who, id: created.userId, cookie: await signIn(who) };
}
