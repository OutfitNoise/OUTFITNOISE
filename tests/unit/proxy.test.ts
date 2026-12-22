import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

afterEach(() => vi.unstubAllEnvs());
const policy = () => {
  const response = proxy(new NextRequest("https://kleider.example/schrank", { headers: { "x-nonce": "chosen-by-visitor" } }));
  const csp = response.headers.get("content-security-policy")!;
  return { csp, nonce: /'nonce-([^']+)'/.exec(csp)![1], forwarded: response.headers.get("x-middleware-request-x-nonce") };
};

it("gives every page a new nonce that a visitor cannot choose", () => {
  const [one, two] = [policy(), policy()];
  expect(one.nonce).not.toBe(two.nonce);
  expect(one.forwarded).toBe(one.nonce);
});

it("allows no foreign scripts, frames or form targets", () => {
  vi.stubEnv("NODE_ENV", "production");
  const { csp } = policy();
  const scripts = csp.split("; ").find((d) => d.startsWith("script-src"))!;
  expect(scripts).not.toMatch(/unsafe|https?:|\*/);
  for (const directive of ["object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'", "connect-src 'self'"]) expect(csp.split("; ")).toContain(directive);
});
