import "server-only";
import { isIP, type LookupFunction } from "node:net";
import { Agent, buildConnector, fetch as undiciFetch, type RequestInit as UndiciRequestInit } from "undici";
import { productionPolicy, type AddressPolicy } from "@/lib/ai/address-policy";
import { AiError } from "@/lib/ai/errors";

const CONNECT_TIMEOUT_MS = 10_000;
/** Backstop for calls without their own signal. */
const TIMEOUT_MS = 110_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const FORWARDED_HEADERS = new Set(["accept", "authorization", "content-type", "user-agent"]);

export const isEvents = (contentType: string | null) => !!contentType?.startsWith("text/event-stream");
const bareHost = (hostname: string) => hostname.replace(/^\[|\]$/g, "");
const portOf = (url: { protocol: string; port: string }) => Number(url.port) || (url.protocol === "https:" ? 443 : 80);

function assertScheme(url: URL, policy: AddressPolicy): void {
  if (url.protocol === "https:") return;
  if (url.protocol === "http:" && policy.isReleased(bareHost(url.hostname), portOf(url))) return;
  throw new AiError("invalid_url");
}

/** Returns the one normalised spelling of a provider address, which is also what a stored key is bound to. */
export function assertProviderUrl(baseUrl: string, policy: AddressPolicy = productionPolicy()): string {
  const url = URL.parse(baseUrl.trim());
  if (!url || baseUrl.length > 500 || url.username || url.password || url.search || url.hash) {
    throw new AiError("invalid_url");
  }
  // URL parsing already lower-cases the host and turns 2130706433 or 0x7f.1 into 127.0.0.1.
  url.hostname = url.hostname.replace(/\.$/, "");
  assertScheme(url, policy);
  const host = bareHost(url.hostname);
  if (isIP(host) && !policy.permits(host, policy.isReleased(host, portOf(url)))) throw new AiError("blocked_address");
  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}`;
}

/** The check happens on the addresses handed to the socket, so a second DNS answer cannot slip in between. */
function guardedConnector(policy: AddressPolicy): buildConnector.connector {
  return (options, callback) => {
    const host = bareHost(options.hostname);
    const released = policy.isReleased(host, portOf(options));
    // net.connect never calls `lookup` for an IP literal.
    if (isIP(host) && !policy.permits(host, released)) return callback(new AiError("blocked_address"), null);
    const lookup: LookupFunction = (name, { all }, done) => {
      policy.resolve(name).then(
        (found) => {
          const permitted = found.filter(({ address }) => policy.permits(address, released));
          if (!permitted.length) done(new AiError("blocked_address"), []);
          else if (all) done(null, permitted);
          else done(null, permitted[0].address, permitted[0].family);
        },
        (error: NodeJS.ErrnoException) => done(error, []),
      );
    };
    buildConnector({ lookup, timeout: CONNECT_TIMEOUT_MS, allowH2: false })(options, callback);
  };
}

async function* limited(body: AsyncIterable<Uint8Array> | null, maxBytes: number): AsyncGenerator<Uint8Array> {
  let size = 0;
  for await (const chunk of body ?? []) {
    size += chunk.byteLength; // after decompression
    if (size > maxBytes) throw new AiError("provider_error");
    yield chunk;
  }
}
async function readLimited(body: AsyncIterable<Uint8Array> | null, maxBytes: number): Promise<Buffer<ArrayBuffer>> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of limited(body, maxBytes)) chunks.push(chunk);
  return Buffer.concat(chunks);
}
/** The body as it arrives, with the same limits and the same errors as one that is read as a whole. */
function passOn(body: AsyncIterable<Uint8Array> | null, maxBytes: number, asAiError: (error: unknown) => AiError): ReadableStream<Uint8Array> {
  const chunks = limited(body, maxBytes);
  return new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await chunks.next();
        if (done) controller.close(); else controller.enqueue(value);
      } catch (error) {
        controller.error(asAiError(error));
      }
    },
    cancel: async () => void (await chunks.return(undefined)),
  });
}

/**
 * The single way to talk to addresses that a user typed in. Redirects are refused unless `redirects` allows some; every
 * hop then passes the same checks, and the key does not travel to another origin. Every failure leaves as an AiError without
 * details of the request. With `events` a stream of events, or of no named type, is handed on while it arrives; everything else is read first.
 */
export function createSafeFetch(
  policy: AddressPolicy = productionPolicy(),
  { timeoutMs = TIMEOUT_MS, maxBytes = MAX_RESPONSE_BYTES, redirects = 0, events = false } = {},
): typeof globalThis.fetch {
  const dispatcher = new Agent({ connect: guardedConnector(policy) });
  return async (input, init = {}) => {
    let url = new URL(input instanceof Request ? input.url : input);
    assertScheme(url, policy);
    const given = new Headers(init.headers);
    const headers = Object.fromEntries([...given].filter(([name]) => FORWARDED_HEADERS.has(name)));
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    const asAiError = (error: unknown) => {
      if (error instanceof AiError) return error;
      const cause = (error as Error).cause;
      return cause instanceof AiError ? cause : new AiError(signal.aborted ? "timeout" : "unreachable");
    };
    try {
      const ask = () =>
        undiciFetch(url, {
          method: init.method,
          body: init.body as UndiciRequestInit["body"],
          headers,
          signal,
          redirect: "manual",
          dispatcher,
        });
      let response = await ask();
      for (let left = redirects; response.status >= 300 && response.status < 400; left--) {
        await response.body?.cancel();
        const next = URL.parse(response.headers.get("location") ?? "", url);
        if (left <= 0 || !next) throw new AiError("invalid_url");
        assertScheme(next, policy);
        if (next.origin !== url.origin) delete headers.authorization;
        url = next;
        response = await ask();
      }
      const named = response.headers.get("content-type");
      const contentType = named ?? "application/octet-stream";
      if (events && response.ok && (!named || isEvents(named))) {
        return new Response(passOn(response.body, maxBytes, asAiError), { status: response.status, headers: { "content-type": contentType } });
      }
      const body = await readLimited(response.body, maxBytes);
      const answer = new Response(body.length ? body : null, { status: response.status, headers: { "content-type": contentType } });
      // A constructed Response has no address of its own; relative links on the page need the final one.
      return Object.defineProperty(answer, "url", { value: url.href });
    } catch (error) {
      throw asAiError(error);
    }
  };
}
