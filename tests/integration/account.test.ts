// Accounts end to end: sign-in, brute force, password reset by mail, sessions and deletion, against a real database.
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { items } from "@/lib/db/schema";
import { asAdmin } from "../support/users";

const mail = vi.hoisted(() => {
  process.env.SMTP_URL = "smtp://post:smtp-secret@mail.test";
  process.env.MAIL_FROM = "app@mail.test";
  return { send: vi.fn() };
});
vi.mock("nodemailer", () => ({ createTransport: () => ({ sendMail: mail.send }) }));
vi.mock("next/headers", async () => (await import("../support/request")).nextHeaders);
const { BASE, call, invitation, member, ORIGIN, PASSWORD, photo, route, signIn, upload } = await import("../support/http");
const { current } = await import("../support/request");
const authRoute = await import("@/app/api/auth/[...all]/route");
const { drainDeletedFiles } = await import("@/lib/media/store");
const { deleteAccount } = await import("@/lib/auth/delete-account");
const { registerAccount, setupIsOpen } = await import("@/lib/auth/register");
const { getSessionUser, NotSignedInError, requirePageUser } = await import("@/lib/auth/session");
const { withUserTransaction } = await import("@/lib/db/user-transaction");

const post = (path: string, body: object, headers: Record<string, string> = {}) => authRoute.POST(new Request(`${BASE}/api/auth/${path}`, {
  method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, ...headers }, body: JSON.stringify(body),
}));
const exportOf = (cookie: string) => call(route("export/route.ts"), `${BASE}/api/export`, { cookie });
const count = (table: string, column: string, id: string) => asAdmin(async (c) => (await c.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column} = $1`, [id])).rows[0].n as number);
const visit = (cookie = "") => { current.headers = new Headers({ cookie }); };

beforeEach(async () => {
  mail.send.mockReset().mockResolvedValue({});
  await asAdmin((c) => c.query(`DELETE FROM auth."rateLimit"`));
});

describe("sign-in", () => {
  it("stops guessing a password, also with the right one, and keeps other addresses working", async () => {
    const a = await member("guess");
    const attempt = (password: string, ip: string) => post("sign-in/email", { email: a.email, password }, { "x-forwarded-for": ip });
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await attempt(`wrong password ${i}`, "203.0.113.7")).status);
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
    expect((await attempt(PASSWORD, "203.0.113.7")).status).toBe(429);
    expect((await attempt(PASSWORD, "203.0.113.8")).status).toBe(200);
  });

  it("answers a wrong password and an unknown address alike", async () => {
    const a = await member("alike");
    const answers = await Promise.all([a.email, `${randomUUID()}@api.test`].map(async (email) => {
      const response = await post("sign-in/email", { email, password: "not the password" });
      return [response.status, await response.text()];
    }));
    expect(answers[0][0]).toBe(401);
    expect(answers[0]).toEqual(answers[1]);
  });

  it("hands the cookie out for this site only and out of reach of scripts", async () => {
    const a = await member("cookie");
    const [cookie] = (await post("sign-in/email", { email: a.email, password: PASSWORD })).headers.getSetCookie();
    expect(cookie).toMatch(/httponly/i);
    expect(cookie).toMatch(/samesite=lax/i);
  });

  it("never lets anybody choose a role", async () => {
    const a = await member("role");
    await post("update-user", { role: "operator" }, { cookie: a.cookie });
    visit(a.cookie);
    expect((await getSessionUser())?.role).toBe("member");
  });
});

describe("password reset", () => {
  const ask = (email: string) => post("request-password-reset", { email, redirectTo: "/passwort-neu" });

  it("sends a link that works once and ends every session", async () => {
    const a = await member("reset");
    expect((await ask(a.email)).status).toBe(200);
    await vi.waitFor(() => expect(mail.send).toHaveBeenCalledTimes(1));
    const sent = mail.send.mock.calls[0][0] as { to: string; text: string };
    expect(sent.to).toBe(a.email);
    const link = new URL(/https?:\/\/\S+/.exec(sent.text)![0]);
    expect(link.origin).toBe(ORIGIN);
    const token = link.pathname.split("/").at(-1)!;
    expect((await exportOf(a.cookie)).status).toBe(200);
    const next = "a completely new password";
    expect((await post("reset-password", { newPassword: next, token })).status).toBe(200);
    expect((await exportOf(a.cookie)).status).toBe(401);
    expect((await post("reset-password", { newPassword: "a second new password", token })).ok).toBe(false);
    expect((await post("sign-in/email", { email: a.email, password: PASSWORD })).status).toBe(401);
    expect(await signIn({ email: a.email, password: next })).not.toBe("");
  });

  it("does not tell whether an address has an account", async () => {
    const a = await member("known");
    const [known, unknown] = [await ask(a.email), await ask(`${randomUUID()}@api.test`)];
    expect([unknown.status, await unknown.text()]).toEqual([known.status, await known.text()]);
    await vi.waitFor(() => expect(mail.send).toHaveBeenCalled());
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it("logs a failed mail without the link and without the password of the mail server", async () => {
    const a = await member("mailfail");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mail.send.mockRejectedValue(new Error("535 smtp://post:smtp-secret@mail.test refused"));
    await ask(a.email);
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
    const text = JSON.stringify(log.mock.calls);
    log.mockRestore();
    expect(text).toContain("could not be sent");
    for (const secret of ["smtp-secret", "reset-password/", a.email]) expect(text).not.toContain(secret);
  });
});

describe("session", () => {
  it("gives a transaction to the signed-in person only, with their own rows", async () => {
    const [a, b] = [await member("own"), await member("other")];
    expect((await upload(a.cookie, await photo())).status).toBe(200);
    const own = () => withUserTransaction((tx) => tx.select({ userId: items.userId }).from(items));
    visit(a.cookie);
    expect(await own()).toEqual([{ userId: a.id }]);
    visit(b.cookie);
    expect(await own()).toEqual([]);
    visit();
    await expect(own()).rejects.toThrow(NotSignedInError);
  });

  it("sends visitors of a page to the sign-in and lets members in", async () => {
    visit();
    await expect(requirePageUser()).rejects.toMatchObject({ digest: expect.stringContaining("/anmelden") });
    const a = await member("page");
    visit(a.cookie);
    expect(await requirePageUser()).toMatchObject({ id: a.id, email: a.email, role: "member" });
  });

  it("refuses a changed and an expired session", async () => {
    const a = await member("forged");
    expect((await exportOf(a.cookie.replace(/=(.)/, (_, c) => `=${c === "a" ? "b" : "a"}`))).status).toBe(401);
    expect((await exportOf(a.cookie)).status).toBe(200);
    await asAdmin((c) => c.query(`UPDATE auth.session SET "expiresAt" = now() - interval '1 minute' WHERE "userId" = $1`, [a.id]));
    expect((await exportOf(a.cookie)).status).toBe(401);
  });
});

describe("registration", () => {
  it("keeps the invitation when the address is taken or the database refuses", async () => {
    const a = await member("taken");
    const token = await invitation();
    const join = (name: string, email: string) => registerAccount({ admission: { kind: "invitation", token }, name, email, password: PASSWORD });
    expect(await join("Zweite", ` ${a.email.toUpperCase()} `)).toEqual({ ok: false, error: "email_taken" });
    await expect(join("a\0b", `${randomUUID()}@api.test`)).rejects.toThrow();
    expect((await join("Zweite", `${randomUUID()}@api.test`)).ok).toBe(true);
  });
});

describe("deleting an account", () => {
  it("removes every row, session and photo file of this person and nothing of others", async () => {
    const [a, b] = [await member("leaves"), await member("stays")];
    const files = () => readdirSync(process.env.MEDIA_ROOT!).sort();
    expect((await upload(b.cookie, await photo(1))).status).toBe(200);
    await drainDeletedFiles(); // pictures that other tests replaced
    const before = files();
    expect((await upload(a.cookie, await photo())).status).toBe(200);
    expect(files().length).toBeGreaterThan(before.length);
    await deleteAccount(a.id);
    expect(files()).toEqual(before);
    for (const [table, column] of [["app.items", "user_id"], ["app.media", "user_id"], ["app.media_variants", "user_id"], ["app.profiles", "user_id"], ["auth.session", '"userId"'], ["auth.account", '"userId"']]) expect(await count(table, column, a.id), table).toBe(0);
    expect((await exportOf(a.cookie)).status).toBe(401);
    expect((await exportOf(b.cookie)).status).toBe(200);
    expect(await count("app.items", "user_id", b.id)).toBe(1);
  });

  it("hands the operator role on, and opens the setup again when nobody is left", async () => {
    const everybody = () => asAdmin(async (c) => (await c.query(`SELECT id, role FROM auth."user" ORDER BY "createdAt"`)).rows as { id: string; role: string }[]);
    for (const { id } of await everybody()) await deleteAccount(id);
    expect(await everybody()).toEqual([]);
    expect(await setupIsOpen()).toBe(true);
    const first = await registerAccount({ admission: { kind: "setup", code: process.env.SETUP_TOKEN! }, name: "First", email: "first@api.test", password: PASSWORD });
    if (!first.ok) throw new Error(first.error);
    expect(await everybody()).toEqual([{ id: first.userId, role: "operator" }]);
    expect(await setupIsOpen()).toBe(false);
    const [second, third] = [await member("second"), await member("third")];
    await deleteAccount(first.userId);
    expect(await everybody()).toEqual([{ id: second.id, role: "operator" }, { id: third.id, role: "member" }]);
    expect(await setupIsOpen()).toBe(false);
    // Leaves an empty installation behind, as the other files of this project expect it.
    for (const { id } of await everybody()) await deleteAccount(id);
    expect(await setupIsOpen()).toBe(true);
  });
});
