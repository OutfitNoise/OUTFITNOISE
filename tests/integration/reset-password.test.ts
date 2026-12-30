// The recovery script for the server console. tests/ops/drill.mts runs it in the real image; here its limits and failures.
import { Readable } from "node:stream";
import { afterEach, expect, it, vi } from "vitest";
import { asAdmin } from "../support/users";

vi.mock("next/headers", async () => (await import("../support/request")).nextHeaders);
const { BASE, call, member, PASSWORD, route, signIn } = await import("../support/http");

const NEXT = "a completely new password";
const [argv, stdin] = [process.argv, process.stdin];
afterEach(() => {
  process.argv = argv;
  process.exitCode = undefined;
  Object.defineProperty(process, "stdin", { value: stdin, configurable: true });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Runs the script in this process with what somebody types. Returns its exit code and everything it printed. */
async function run(email: string | undefined, typed: string) {
  const printed: string[] = [];
  const keep = (...parts: unknown[]) => { printed.push(parts.join(" ")); };
  vi.spyOn(console, "log").mockImplementation(keep);
  vi.spyOn(console, "error").mockImplementation(keep);
  vi.spyOn(process.stdout, "write").mockImplementation((text) => { keep(text); return true; });
  vi.spyOn(process, "exit").mockImplementation((code) => { throw Object.assign(new Error("exit"), { code }); });
  Object.defineProperty(process, "stdin", { value: Readable.from([Buffer.from(typed)]), configurable: true });
  process.argv = ["node", "reset-password.mjs", ...(email === undefined ? [] : [email])];
  process.exitCode = undefined;
  vi.resetModules();
  const code = await import("../../scripts/reset-password.mjs" as string).then(() => process.exitCode ?? 0, (error) => error.code);
  vi.restoreAllMocks();
  return { code, printed: printed.join("\n") };
}
const works = async (cookie: string) => (await call(route("export/route.ts"), `${BASE}/api/export`, { cookie })).status === 200;

it("sets a password that the sign-in accepts, ends every session and never shows it", async () => {
  const [a, b] = [await member("recovers"), await member("untouched")];
  // The backspace takes the x away again.
  const { code, printed } = await run(` ${a.email.toUpperCase()} `, `${NEXT}x\u007f\r`);
  expect(code).toBe(0);
  expect(printed).toContain("Password changed");
  expect(printed).not.toContain(NEXT);
  // The sessions have to end also when the clock of the app is behind the clock of the database.
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() - 5_000 });
  expect([await works(a.cookie), await works(b.cookie)]).toEqual([false, true]);
  vi.useRealTimers();
  expect(await works(await signIn({ email: a.email, password: NEXT }))).toBe(true);
  await expect(signIn({ email: a.email, password: PASSWORD })).rejects.toThrow();
});

it("gives an account without a password one", async () => {
  const a = await member("nopassword");
  await asAdmin((c) => c.query(`DELETE FROM auth.account WHERE "userId" = $1`, [a.id]));
  expect((await run(a.email, `${NEXT}\n`)).code).toBe(0);
  expect(await works(await signIn({ email: a.email, password: NEXT }))).toBe(true);
});

it("changes nothing without an address, for an unknown one, a short password or Ctrl+C", async () => {
  const a = await member("keeps");
  expect((await run(undefined, "")).code).toBe(1);
  expect(await run("nobody@reset.test", `${NEXT}\n`)).toMatchObject({ code: 1, printed: expect.stringContaining("No account") });
  expect((await run(a.email, "short\n")).code).toBe(1);
  expect((await run(a.email, `${"x".repeat(129)}\n`)).code).toBe(1);
  expect((await run(a.email, "a comp\u0003")).code).toBe(130);
  expect(await works(a.cookie)).toBe(true);
  expect(await works(await signIn(a))).toBe(true);
});
