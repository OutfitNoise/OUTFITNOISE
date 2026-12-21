import "server-only";
import { addressPolicy, type AddressPolicy } from "@/lib/ai/address-policy";
import { AiError } from "@/lib/ai/errors";
import { consumeAiLimit } from "@/lib/ai/limits";
import { createSafeFetch } from "@/lib/ai/safe-fetch";
import { MAX_UPLOAD_BYTES, processPhoto, type Picture } from "@/lib/media/process";
import { readShopPage, type ShopPage, type ShopProduct, type ShopVariant } from "@/lib/shop/page";

const MESSAGES = {
  blocked: "Dieser Shop lässt OUTFITNOISE nicht auf die Seite. Der Link bleibt gespeichert; das Bild kannst du selbst hochladen.",
  missing: "Diese Seite gibt es im Shop nicht mehr. Prüfe den Link.",
  unreachable: "Der Shop ist nicht erreichbar. Prüfe den Link oder versuch es später noch einmal.",
  empty: "Auf dieser Seite stehen keine lesbaren Produktdaten. Nimm den Link direkt vom Produkt oder lade das Bild selbst hoch.",
  limit: "Du hast gerade sehr viele Shop-Seiten abgefragt. In einer Stunde geht es weiter.",
} as const;
export class ShopError extends Error {
  override readonly name = "ShopError";
  constructor(readonly code: keyof typeof MESSAGES) {
    super(MESSAGES[code]);
  }
}

export type ShopFinding = ShopProduct & {
  /** WebP, already decoded and re-encoded here, as base64, the best one first. Empty when the page has none that can be read. */
  pictures: string[]; variants: ShopVariant[];
};

const TIMEOUT_MS = 12_000;
const REDIRECTS = 4;
/** Smaller pictures are only of use when there is no better one. */
const LARGE_ENOUGH = 600;
/** After this no further picture is started; those already here are enough to choose from. */
const PICTURES_MS = 15_000;
/** Says what it is and nothing about who runs it. Shops that refuse it are not tricked. */
const USER_AGENT = "Mozilla/5.0 (compatible; LinkPreview/1.0)";

async function load(target: string, accept: string, maxBytes: number, policy: AddressPolicy): Promise<Response> {
  try {
    const safeFetch = createSafeFetch(policy, { timeoutMs: TIMEOUT_MS, maxBytes, redirects: REDIRECTS });
    return await safeFetch(target, { headers: { accept, "user-agent": USER_AGENT } });
  } catch (error) {
    throw error instanceof AiError ? new ShopError("unreachable") : error;
  }
}

/** One page, without its pictures. Callers count the request against a limit of the person. */
export async function readShop(url: string, color: string | null, policy: AddressPolicy): Promise<ShopPage> {
  const page = await load(url, "text/html,application/xhtml+xml", 5 * 1024 * 1024, policy);
  if (page.status === 404 || page.status === 410) throw new ShopError("missing");
  if (page.status >= 500 && page.status !== 503) throw new ShopError("unreachable");
  if (!page.ok) throw new ShopError("blocked");
  const product = readShopPage(decode(await page.arrayBuffer(), page.headers.get("content-type")), page.url, color);
  if (!product) throw new ShopError("empty");
  return product;
}

/**
 * Reads one product page. `url` comes from `shopUrl`. Unlike an AI provider, a shop is always public: targets that the
 * operator released for AI stay out of reach here. `color` picks one of the variants an earlier answer named.
 */
export async function lookUpShop(userId: string, url: string, color: string | null = null, policy: AddressPolicy = addressPolicy([])): Promise<ShopFinding> {
  await consumeAiLimit(userId, "shop").catch((error) => {
    throw error instanceof AiError ? new ShopError("limit") : error;
  });
  const product = await readShop(url, color, policy);
  const { imageUrls, ...facts } = product;
  const found: Picture[] = [];
  const deadline = Date.now() + PICTURES_MS;
  // In pairs: decoding many large pictures at once would need too much memory.
  for (let i = 0; i < imageUrls.length && Date.now() < deadline; i += 2) {
    const pair = await Promise.all(imageUrls.slice(i, i + 2).map((target) => fetchPictures(target, policy)));
    found.push(...pair.flatMap((sizes) => sizes?.filter((p) => p.variant === "full") ?? []));
  }
  const edge = (p: Picture) => Math.max(p.width, p.height);
  const large = found.filter((p) => edge(p) >= LARGE_ENOUGH);
  const best = large.length ? large : found.sort((a, b) => edge(b) - edge(a)).slice(0, 1);
  const pictures = [...new Set(best.map((p) => p.data.toString("base64")))];
  if (!facts.name && !pictures.length) throw new ShopError("empty");
  return { ...facts, pictures };
}

/** All sizes of one picture, decoded and re-encoded here. Null when it cannot be had; the facts are useful without it. */
export async function fetchPictures(url: string, policy: AddressPolicy): Promise<Picture[] | null> {
  try {
    const response = await load(url, "image/webp,image/jpeg,image/png", MAX_UPLOAD_BYTES, policy);
    return response.ok ? await processPhoto(Buffer.from(await response.arrayBuffer())) : null;
  } catch {
    return null;
  }
}

function decode(body: ArrayBuffer, contentType: string | null): string {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType ?? "")?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}
