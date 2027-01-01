import "server-only";
import { addressPolicy, type AddressPolicy } from "@/lib/ai/address-policy";
import { AiError } from "@/lib/ai/errors";
import { consumeAiLimit } from "@/lib/ai/limits";
import { createSafeFetch } from "@/lib/ai/safe-fetch";
import { MAX_UPLOAD_BYTES, processPhoto, type Picture } from "@/lib/media/process";
import { readShopPage, type ShopPage, type ShopProduct, type ShopVariant } from "@/lib/shop/page";

/** The sentences are in messages/<locale>.json under "errors.shop". */
export type ShopErrorCode = "blocked" | "missing" | "unreachable" | "empty" | "limit";
export class ShopError extends Error {
  override readonly name = "ShopError";
  constructor(readonly code: ShopErrorCode) {
    super(code);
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
const PICTURES_MS = 25_000;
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

const ONLY_A_PICTURE: Omit<ShopPage, "imageUrls"> = { name: null, brand: null, material: null, priceCents: null, color: null, sku: null, gtin: null, variants: [] };

/** One page, without its pictures. Callers count the request against a limit of the person. `anyPage`: a page that sells nothing, or a picture itself, will do. */
export async function readShop(url: string, color: string | null, policy: AddressPolicy, anyPage = false): Promise<ShopPage> {
  const page = await load(url, "text/html,application/xhtml+xml", 5 * 1024 * 1024, policy);
  if (page.status === 404 || page.status === 410) throw new ShopError("missing");
  if (page.status >= 500 && page.status !== 503) throw new ShopError("unreachable");
  if (!page.ok) throw new ShopError("blocked");
  if (anyPage && page.headers.get("content-type")?.startsWith("image/")) return { ...ONLY_A_PICTURE, imageUrls: [page.url] };
  const product = readShopPage(decode(await page.arrayBuffer(), page.headers.get("content-type")), page.url, color, anyPage);
  if (!product) throw new ShopError("empty");
  return product;
}

/**
 * Reads one product page. `url` comes from `shopUrl`. Unlike an AI provider, a shop is always public: targets that the
 * operator released for AI stay out of reach here. `color` picks one of the variants an earlier answer named.
 */
export async function lookUpShop(userId: string, url: string, { color = null, anyPage = false }: { color?: string | null; anyPage?: boolean } = {}, policy: AddressPolicy = addressPolicy([])): Promise<ShopFinding> {
  await consumeAiLimit(userId, "shop").catch((error) => {
    throw error instanceof AiError ? new ShopError("limit") : error;
  });
  const product = await readShop(url, color, policy, anyPage);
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
