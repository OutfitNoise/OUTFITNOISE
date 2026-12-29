import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sources = globSync("{lib,app,components}/**/*.{ts,tsx}").map((file) => ({
  file: file.replaceAll("\\", "/"),
  code: readFileSync(file, "utf8"),
}));
const filesWith = (pattern: RegExp) => sources.filter(({ code }) => pattern.test(code)).map(({ file }) => file).sort();

it("decrypts provider keys in one place only", () => {
  expect(filesWith(/\bloadProviderAccess\b/)).toEqual(["lib/ai/client.ts", "lib/ai/credentials.ts"]);
});

it("hands out the access to a ChatGPT plan in one place only", () => {
  expect(filesWith(/\bplanToken\b/)).toEqual(["lib/ai/chatgpt.ts", "lib/ai/client.ts"]);
});

it("creates providers only with the guarded HTTP client", () => {
  expect(filesWith(/\bcreateOpenAICompatible\b/)).toEqual(["lib/ai/client.ts"]);
});
