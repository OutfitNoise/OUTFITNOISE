import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const key = (bytes = 32) => randomBytes(bytes).toString("base64");
const GOOD: Record<string, string> = {
  BETTER_AUTH_URL: "https://kleider.example//", BETTER_AUTH_SECRET: "s", SETUP_TOKEN: "t", ENCRYPTION_KEY: key(), MEDIA_ENCRYPTION_KEY: key(), MEDIA_ROOT: "/data",
  DB_HOST: "db", DB_PORT: "5432", DB_NAME: "n", DB_USER: "u", DB_PASSWORD: "p", AUTH_DB_USER: "au", AUTH_DB_PASSWORD: "ap",
};
const load = async (more: Record<string, string> = {}) => {
  for (const [name, value] of Object.entries({ ...GOOD, ...more })) vi.stubEnv(name, value);
  vi.resetModules();
  return (await import("@/lib/env")).env();
};
beforeEach(() => { for (const name of ["ENCRYPTION_KEY_VERSION", "ENCRYPTION_KEY_PREVIOUS", "AI_ALLOWED_PRIVATE_HOSTS", "DEFAULT_AI_ENABLED", "DEFAULT_AI_BASE_URL"]) vi.stubEnv(name, ""); });
afterEach(() => vi.unstubAllEnvs());

it("stops the start when a value is missing", async () => {
  for (const name of Object.keys(GOOD)) await expect(load({ [name]: "" }), name).rejects.toThrow(`Missing environment variable ${name}`);
});

it("refuses every key that is not exactly 32 bytes of base64, without repeating it", async () => {
  for (const bad of [key(31), key(33), key(16), randomBytes(32).toString("hex"), `${key().slice(0, -2)}!=`, "not a key"]) {
    const error = await load({ MEDIA_ENCRYPTION_KEY: bad }).then(() => null, (e: Error) => e);
    expect(error?.message, bad).toBe("MEDIA_ENCRYPTION_KEY must be base64 for exactly 32 bytes");
  }
});

it("reads the previous key for a rotation and refuses a broken one", async () => {
  const old = key();
  const { aiKeys, mediaKeys } = await load({ ENCRYPTION_KEY_VERSION: "2", ENCRYPTION_KEY_PREVIOUS: `1:${old}` });
  expect(aiKeys.current).toBe(2);
  expect([...aiKeys.keys].map(([version, value]) => [version, value.toString("base64")])).toEqual([[2, GOOD.ENCRYPTION_KEY], [1, old]]);
  expect(mediaKeys.keys.size).toBe(1);
  for (const bad of [old, `x:${old}`, `1:${key(16)}`, "1:"]) await expect(load({ ENCRYPTION_KEY_PREVIOUS: bad }), bad).rejects.toThrow("ENCRYPTION_KEY_PREVIOUS must look like");
});

it("releases private hosts and offers a provider only when the operator says so", async () => {
  const plain = await load({ DEFAULT_AI_BASE_URL: "https://ai.example/v1" });
  expect([plain.aiAllowedPrivateHosts, plain.defaultAi, plain.baseUrl]).toEqual([[], undefined, "https://kleider.example"]);
  const open = await load({ AI_ALLOWED_PRIVATE_HOSTS: " NAS.local:11434, ,10.0.0.5 ", DEFAULT_AI_ENABLED: "true", DEFAULT_AI_BASE_URL: "https://ai.example/v1" });
  expect(open.aiAllowedPrivateHosts).toEqual(["nas.local:11434", "10.0.0.5"]);
  expect(open.defaultAi?.baseUrl).toBe("https://ai.example/v1");
});
