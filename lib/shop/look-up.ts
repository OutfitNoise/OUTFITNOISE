import "server-only";
import { addressPolicy, type AddressPolicy } from "@/lib/ai/address-policy";
import { AiError } from "@/lib/ai/errors";
import { consumeAiLimit } from "@/lib/ai/limits";
import { createSafeFetch } from "@/lib/ai/safe-fetch";
import { MAX_UPLOAD_BYTES, processPhoto, type Picture } from "@/lib/media/process";
import { readShopPage, type ShopProduct } from "@/lib/shop/page";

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

export type ShopFinding = Omit<ShopProduct, "imageUrl"> & {
  /** WebP, already decoded and re-encoded here, as base64. Null when the page has none that can be read. */
  picture: string | null;
};

const TIMEOUT_MS = 12_000;
const REDIRECTS = 4;
/** Below this the second picture of the page is tried as well. */
const LARGE_ENOUGH = 600;
/** Says what it is and nothing about who runs it. Shops that refuse it are not tricked. */
const USER_AGENT = "Mozilla/5.0 (compatible; LinkPreview/1.0)";

/**
 * Reads one product page. `url` comes from `shopUrl`. Unlike an AI provider, a shop is always public: targets that the
 * operator released for AI stay out of reach here.
 */
export async function lookUpShop(userId: string, url: string, policy: AddressPolicy = addressPolicy([])): Promise<ShopFinding> {
  await consumeAiLimit(userId, "shop").catch((error) => {
    throw error instanceof AiError ? new ShopError("limit") : error;
  });
  const load = async (target: string, accept: string, maxBytes: number) => {
    try {
      const safeFetch = createSafeFetch(policy, { timeoutMs: TIMEOUT_MS, maxBytes, redirects: REDIRECTS });
      return await safeFetch(target, { headers: { accept, "user-agent": USER_AGENT } });
    } catch (error) {
      throw error instanceof AiError ? new ShopError("unreachable") : error;
    }
  };
  const page = await load(url, "text/html,application/xhtml+xml", 5 * 1024 * 1024);
  if (page.status === 404 || page.status === 410) throw new ShopError("missing");
  if (page.status >= 500 && page.status !== 503) throw new ShopError("unreachable");
  if (!page.ok) throw new ShopError("blocked");
  const product = readShopPage(decode(await page.arrayBuffer(), page.headers.get("content-type")), page.url);
  if (!product) throw new ShopError("empty");
  const { imageUrl, previewUrl, ...facts } = product;
  let best: Picture | null = null;
  for (const target of new Set([imageUrl, previewUrl])) {
    if (!target || (best && Math.max(best.width, best.height) >= LARGE_ENOUGH)) continue;
    const found = await loadPicture(() => load(target, "image/webp,image/jpeg,image/png", MAX_UPLOAD_BYTES));
    if (found && (!best || found.width > best.width)) best = found;
  }
  const picture = best?.data.toString("base64") ?? null;
  if (!facts.name && !picture) throw new ShopError("empty");
  return { ...facts, picture };
}

async function loadPicture(load: () => Promise<Response>): Promise<Picture | null> {
  try {
    const response = await load();
    if (!response.ok) return null;
    return (await processPhoto(Buffer.from(await response.arrayBuffer()))).find((p) => p.variant === "full")!;
  } catch {
    return null; // The facts of the page are useful without it.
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
