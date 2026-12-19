import { describe, expect, it } from "vitest";
import { addressPolicy, permitsAddress } from "@/lib/ai/address-policy";
import { AiError } from "@/lib/ai/errors";
import { assertProviderUrl } from "@/lib/ai/safe-fetch";

const codeOf = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    if (error instanceof AiError) return error.code;
    throw error;
  }
  return "ok";
};

describe("permitsAddress", () => {
  it.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])("allows public %s", (address) => {
    expect(permitsAddress(address, false)).toBe(true);
  });

  it.each(["10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.20", "fd12:3456::1", "::ffff:192.168.1.20"])(
    "allows private %s only when released",
    (address) => {
      expect(permitsAddress(address, false)).toBe(false);
      expect(permitsAddress(address, true)).toBe(true);
    },
  );

  it.each([
    ["loopback", "127.0.0.1"], ["loopback", "127.8.8.8"], ["loopback", "::1"], ["mapped loopback", "::ffff:127.0.0.1"],
    ["mapped loopback", "::ffff:7f00:1"], ["compatible loopback", "::7f00:1"], ["unspecified", "0.0.0.0"],
    ["unspecified", "::"], ["this network", "0.1.2.3"], ["link-local", "169.254.1.1"], ["metadata", "169.254.169.254"],
    ["mapped metadata", "::ffff:a9fe:a9fe"], ["metadata in ULA", "fd00:ec2::254"], ["metadata, public", "168.63.129.16"],
    ["link-local", "fe80::1"], ["link-local with zone", "fe80::1%eth0"], ["site-local", "fec0::1"], ["CGNAT", "100.64.0.1"],
    ["CGNAT metadata", "100.100.100.200"], ["multicast", "224.0.0.1"], ["multicast", "ff02::1"],
    ["broadcast", "255.255.255.255"], ["benchmark", "198.18.0.1"], ["reserved", "240.0.0.1"], ["documentation", "2001:db8::1"],
    ["NAT64", "64:ff9b::7f00:1"], ["NAT64 to public", "64:ff9b::808:808"], ["local NAT64", "64:ff9b:1::a00:1"],
    ["6to4", "2002:7f00:1::1"], ["teredo", "2001:0:1::1"], ["unallocated", "4000::1"], ["not an address", "localhost"],
  ])("blocks %s %s even when released", (_, address) => {
    expect(permitsAddress(address, true)).toBe(false);
  });
});

describe("assertProviderUrl", () => {
  const strict = addressPolicy([]);
  const released = addressPolicy(["ollama.lan:11434", "192.168.1.20:1234", "nas.lan", "[fd12::5]:8080"]);

  it.each([
    ["https://API.OpenAI.com/v1/", "https://api.openai.com/v1"],
    [" https://api.openai.com:443/v1// ", "https://api.openai.com/v1"],
    ["https://api.groq.com./openai/v1", "https://api.groq.com/openai/v1"],
    ["https://example.com", "https://example.com"],
    ["https://example.com:8443/V1", "https://example.com:8443/V1"],
  ])("normalises %s", (given, expected) => {
    expect(assertProviderUrl(given, strict)).toBe(expected);
    expect(assertProviderUrl(expected, strict)).toBe(expected);
  });

  it.each([
    "", "nonsense", "api.openai.com/v1", "http://api.openai.com/v1", "ftp://example.com", "file:///etc/passwd",
    "https://user:secret@example.com/v1", "https://example.com/v1?key=1", "https://example.com/v1#x",
    `https://example.com/${"a".repeat(600)}`,
  ])("rejects %s as invalid_url", (url) => {
    expect(codeOf(() => assertProviderUrl(url, strict))).toBe("invalid_url");
  });

  it.each([
    "https://127.0.0.1/v1", "https://2130706433/v1", "https://0x7f.1/v1", "https://0177.0.0.1/", "https://127.1/",
    "https://127.0.0.1./", "https://[::1]/v1", "https://[::ffff:127.0.0.1]/", "https://[::ffff:a9fe:a9fe]/",
    "https://169.254.169.254/latest", "https://0/", "https://192.168.1.20/v1", "https://10.1/", "https://[fd12::5]/",
    "https://[64:ff9b::a00:1]/", "https://100.64.0.1/",
  ])("blocks the literal %s", (url) => {
    expect(codeOf(() => assertProviderUrl(url, strict))).toBe("blocked_address");
  });

  it("opens http and private targets for exactly the released host and port", () => {
    expect(assertProviderUrl("http://ollama.lan:11434/v1", released)).toBe("http://ollama.lan:11434/v1");
    expect(assertProviderUrl("http://192.168.1.20:1234/v1", released)).toBe("http://192.168.1.20:1234/v1");
    expect(assertProviderUrl("http://[fd12::5]:8080/v1", released)).toBe("http://[fd12::5]:8080/v1");
    expect(assertProviderUrl("http://nas.lan:9999", released)).toBe("http://nas.lan:9999");
    expect(codeOf(() => assertProviderUrl("http://ollama.lan:11435/v1", released))).toBe("invalid_url");
    expect(codeOf(() => assertProviderUrl("http://x.ollama.lan:11434/v1", released))).toBe("invalid_url");
    expect(codeOf(() => assertProviderUrl("https://192.168.1.20:1235/v1", released))).toBe("blocked_address");
    expect(codeOf(() => assertProviderUrl("https://192.168.1.21:1234/v1", released))).toBe("blocked_address");
  });

  it("keeps loopback blocked although it was released", () => {
    const careless = addressPolicy(["127.0.0.1", "[::1]", "169.254.169.254"]);
    for (const url of ["http://127.0.0.1:11434/v1", "http://[::1]/v1", "http://169.254.169.254/"]) {
      expect(codeOf(() => assertProviderUrl(url, careless))).toBe("blocked_address");
    }
  });
});
