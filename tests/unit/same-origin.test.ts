import { expect, it, vi } from "vitest";
import { isSameOrigin } from "@/lib/server/guard";

let baseUrl = "";
vi.mock("@/lib/env", () => ({ env: () => ({ baseUrl }) }));
const from = (origin: string | null, host: string) => isSameOrigin(new Request("http://app:3000/api/items", { method: "POST", headers: { host, ...(origin === null ? {} : { origin }) } }));

it("accepts the address in the browser, even when the configured one carries a port or an old domain", () => {
  for (baseUrl of ["https://kleider.example", "https://kleider.example:3000", "https://old.example"]) expect(from("https://kleider.example", "kleider.example"), baseUrl).toBe(true);
});
it("accepts the configured address behind a proxy that rewrites the host", () => {
  baseUrl = "https://kleider.example";
  expect(from("https://kleider.example", "app:3000")).toBe(true);
});
it("refuses other sites, a missing and an opaque origin", () => {
  baseUrl = "https://kleider.example";
  for (const origin of ["https://evil.example", "https://kleider.example.evil.example", "https://kleider.example:8443", "null", null]) expect(from(origin, "kleider.example"), String(origin)).toBe(false);
});
