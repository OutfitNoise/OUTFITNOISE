import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addressPolicy } from "@/lib/ai/address-policy";
import { createSafeFetch } from "@/lib/ai/safe-fetch";
import { startMockProvider, type MockProvider } from "@/tests/support/mock-provider";
import { openPolicy } from "./open-policy";

let mock: MockProvider;
beforeAll(async () => {
  mock = await startMockProvider({ slowMs: 5_000 });
});
afterAll(() => mock.close());
beforeEach(() => mock.setMode("ok"));

const loopback = { address: "127.0.0.1", family: 4 };

describe("connection checks", () => {
  it("blocks an IP literal at connect time even when its host was released", async () => {
    const safeFetch = createSafeFetch(addressPolicy(["127.0.0.1"]));
    await expect(safeFetch(`${mock.baseUrl}/models`)).rejects.toMatchObject({ code: "blocked_address" });
    expect(mock.requests).toHaveLength(0);
  });

  it("blocks a harmless name that resolves to loopback", async () => {
    const policy = { ...addressPolicy(["provider.test"]), resolve: async () => [loopback] };
    const request = createSafeFetch(policy)(`http://provider.test:${mock.port}/v1/models`);
    await expect(request).rejects.toMatchObject({ code: "blocked_address" });
    expect(mock.requests).toHaveLength(0);
  });

  it("judges the very answer it connects to, so a rebinding name gains nothing", async () => {
    // The name is harmless for the first lookup and points to loopback from then on.
    const answers = [[{ address: "203.0.114.7", family: 4 }]];
    const resolve = vi.fn(async () => answers.shift() ?? [loopback]);
    const policy = { ...addressPolicy(["rebind.test"]), resolve };
    expect((await policy.resolve())[0].address).toBe("203.0.114.7"); // what a check-then-fetch design would trust
    const request = createSafeFetch(policy)(`http://rebind.test:${mock.port}/v1/models`);
    await expect(request).rejects.toMatchObject({ code: "blocked_address" });
    expect(mock.requests).toHaveLength(0);
  });

  it("resolves once per connection and dials only permitted addresses of a mixed answer", async () => {
    const resolve = vi.fn(async () => [{ address: "10.9.9.9", family: 4 }, loopback]);
    const permits = (address: string) => address === "127.0.0.1";
    const safeFetch = createSafeFetch({ isReleased: () => true, permits, resolve });
    const response = await safeFetch(`http://mixed.test:${mock.port}/v1/models`);
    expect(response.status).toBe(200);
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it("refuses plain http for a host that is not released", async () => {
    await expect(createSafeFetch(addressPolicy([]))("http://example.com/v1")).rejects.toMatchObject({ code: "invalid_url" });
  });

  it("reports an unknown name and a closed port as unreachable", async () => {
    const resolve = async () => Promise.reject(Object.assign(new Error("nope"), { code: "ENOTFOUND" }));
    await expect(createSafeFetch({ ...openPolicy, resolve })("http://gone.test/v1")).rejects.toMatchObject({ code: "unreachable" });
    await expect(createSafeFetch(openPolicy)("http://127.0.0.1:1/v1")).rejects.toMatchObject({ code: "unreachable" });
  });
});

describe("request and response", () => {
  it("forwards only harmless headers", async () => {
    await createSafeFetch(openPolicy)(`${mock.baseUrl}/models`, {
      headers: {
        authorization: "Bearer k", cookie: "session=1", "x-forwarded-for": "1.2.3.4", "x-internal-auth": "secret",
        "proxy-authorization": "x",
      },
    });
    const { headers } = mock.requests[0];
    expect(headers.authorization).toBe("Bearer k");
    for (const name of ["cookie", "x-forwarded-for", "x-internal-auth", "proxy-authorization"]) expect(headers[name]).toBeUndefined();
  });

  it("does not follow a redirect", async () => {
    mock.setMode("redirect");
    await expect(createSafeFetch(openPolicy)(`${mock.baseUrl}/models`)).rejects.toMatchObject({ code: "invalid_url" });
    expect(mock.requests.map((request) => request.path)).toEqual(["/v1/models"]);
  });

  it("checks every allowed redirect like a first call and keeps the key at home", async () => {
    const home = createServer((request, response) => {
      response.writeHead(302, { location: request.url === "/inside" ? "http://169.254.169.254/latest" : `${mock.baseUrl}/models` }).end();
    });
    await new Promise<void>((done) => home.listen(0, "127.0.0.1", done));
    const origin = `http://127.0.0.1:${(home.address() as AddressInfo).port}`;
    const policy = { ...openPolicy, permits: (address: string) => address === "127.0.0.1" };
    const safeFetch = createSafeFetch(policy, { redirects: 2 });
    const response = await safeFetch(`${origin}/`, { headers: { authorization: "Bearer k" } });
    expect(response.url).toBe(`${mock.baseUrl}/models`);
    expect(mock.requests[0].headers.authorization).toBeUndefined();
    await expect(safeFetch(`${origin}/inside`)).rejects.toMatchObject({ code: "blocked_address" });
    home.close();
  });

  it("stops reading an oversized body", async () => {
    mock.setMode("huge");
    const safeFetch = createSafeFetch(openPolicy, { maxBytes: 100_000 });
    await expect(safeFetch(`${mock.baseUrl}/models`)).rejects.toMatchObject({ code: "provider_error" });
  });

  it("gives up after its own timeout and on the caller's signal", async () => {
    mock.setMode("slow");
    const url = `${mock.baseUrl}/models`;
    await expect(createSafeFetch(openPolicy, { timeoutMs: 100 })(url)).rejects.toMatchObject({ code: "timeout" });
    await expect(createSafeFetch(openPolicy)(url, { signal: AbortSignal.timeout(100) })).rejects.toMatchObject({ code: "timeout" });
  });
});
