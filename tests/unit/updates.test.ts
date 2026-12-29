import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { isNewer, readVersion } from "@/lib/domain/version";

const settings = { updateCheck: true };
vi.mock("@/lib/env", () => ({ env: () => settings }));
const github = vi.fn<typeof fetch>();
const release = (tag_name: unknown) => async () => Response.json({ tag_name, html_url: "https://evil.example.test" });
/** A server that has just started and remembers nothing. */
const fresh = async () => {
  vi.resetModules();
  return (await import("@/lib/server/updates")).checkForUpdates;
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-10T10:00:00Z") });
  vi.stubGlobal("fetch", github.mockReset());
  vi.spyOn(console, "error").mockImplementation(() => {});
  settings.updateCheck = true;
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

it("compares numbers, not letters, and puts a pre-release before its stable version", () => {
  expect(isNewer("0.10.0", "0.9.9")).toBe(true);
  expect(isNewer("1.0.0", "0.99.99")).toBe(true);
  expect(isNewer("0.9.0", "0.10.0")).toBe(false);
  expect(isNewer("0.9.0", "0.9.0")).toBe(false);
  expect(isNewer("0.9.0", "0.9.0-rc.1")).toBe(true);
  expect(isNewer("0.8.0", "0.9.0-rc.1")).toBe(false);
});
it("reads versions only, and none from a build that was never released", () => {
  expect([readVersion("v0.9.0"), readVersion("1.2.3-rc.1")]).toEqual(["0.9.0", "1.2.3-rc.1"]);
  expect(["", undefined, "0.0.0-ci", "main", "1.2", "1.2.3/../../x"].map(readVersion)).toEqual(Array(6).fill(null));
});
it("names a newer version with a link of its own, and tells GitHub nothing about this server", async () => {
  github.mockImplementation(release("v0.10.0"));
  const check = await fresh();
  expect(await check("0.9.0")).toEqual({ state: "newer", version: "0.10.0", url: "https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.10.0" });
  expect(await check("0.10.0")).toEqual({ state: "current" });
  expect(JSON.stringify(github.mock.calls)).not.toContain("0.9.0");
});
it("asks once for many visits, and notices a release within a quarter of an hour", async () => {
  github.mockImplementation(release("v0.9.0"));
  const check = await fresh();
  await Promise.all([check("0.9.0"), check("0.9.0")]);
  later(14);
  await check("0.9.0");
  expect(github).toHaveBeenCalledTimes(1);
  github.mockImplementation(release("v0.9.1"));
  later(2);
  expect(await check("0.9.0")).toMatchObject({ state: "newer", version: "0.9.1" });
});
it.each([
  ["no connection", async () => { throw new TypeError("fetch failed"); }],
  ["a limit", async () => new Response("", { status: 403 })],
  ["nonsense", release("<script>")],
])("says so after %s, leaves GitHub alone for a while and then tries again", async (_, answer) => {
  github.mockImplementation(answer);
  const check = await fresh();
  expect(await check("0.9.0")).toEqual({ state: "failed" });
  await check("0.9.0");
  expect(github).toHaveBeenCalledTimes(1);
  later(16);
  github.mockImplementation(release("v0.9.0"));
  expect(await check("0.9.0")).toEqual({ state: "current" });
});
it("asks nobody when the operator switched it off", async () => {
  settings.updateCheck = false;
  expect(await (await fresh())("0.9.0")).toEqual({ state: "off" });
  expect(github).not.toHaveBeenCalled();
});
