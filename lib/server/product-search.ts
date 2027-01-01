import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { addressPolicy, type AddressPolicy } from "@/lib/ai/address-policy";
import { readAiSettings } from "@/lib/ai/credentials";
import { AiError } from "@/lib/ai/errors";
import { comparisonSheet } from "@/lib/ai/image";
import { consumeAiLimit } from "@/lib/ai/limits";
import { findProducts, judgeProducts } from "@/lib/ai/tasks";
import { items, productSearches } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { ranked, SEARCH_LIMITS, type Candidate } from "@/lib/domain/product-search";
import { pageKey, shopUrl, withoutTracking } from "@/lib/domain/shop-url";
import type { Crop } from "@/lib/domain/types";
import { processPhoto } from "@/lib/media/process";
import { loadItemPhoto } from "@/lib/media/store";
import { getProfile } from "@/lib/server/profile";
import { fetchPictures, readShop, ShopError } from "@/lib/shop/look-up";

export type CandidateView = Omit<Candidate, "imageUrl"> & { host: string; /** Small WebP as base64, made by this server. */ picture: string | null };
export type SearchResult = { id: string; candidates: CandidateView[] };

const KEEP_DAYS = 90;
/** Pages may wait side by side; decoding pictures needs memory. */
const PAGES = 4;
const PICTURES = 2;
const publicOnly = addressPolicy([]);

async function inGroups<T, R>(list: T[], size: number, work: (entry: T) => Promise<R>): Promise<R[]> {
  const done: R[] = [];
  for (let i = 0; i < list.length; i += size) done.push(...(await Promise.all(list.slice(i, i + size).map(work))));
  return done;
}
const picturesOf = async (candidate: Candidate, policy: AddressPolicy) => (candidate.imageUrl ? fetchPictures(candidate.imageUrl, policy) : null);

async function view(candidate: Candidate, policy: AddressPolicy): Promise<CandidateView> {
  const { url, name, brand, color, priceCents, match, reason } = candidate;
  const thumb = (await picturesOf(candidate, policy))?.find((p) => p.variant === "thumb");
  return { url, name, brand, color, priceCents, match, reason, host: pageKey(url).host, picture: thumb?.data.toString("base64") ?? null };
}

/**
 * Asks the provider and then reads every page itself. A product the model made up has no page and falls away here. A shop
 * that keeps our server out stays when the search tool itself has named the page.
 */
async function search(userId: string, input: { query: string; country: string; used: boolean; wanted: boolean; without: string[] }, policy: AddressPolicy): Promise<Candidate[]> {
  const { products, sources, images } = await findProducts(userId, input);
  const page = (url: string) => { const link = shopUrl(url); return link && pageKey(link).page; };
  const known = new Map(sources.flatMap((s) => { const key = page(s.url); return key ? [[key, s.title] as const] : []; }));
  const pictured = new Map(images.flatMap((i) => { const key = page(i.pageUrl); return key ? [[key, i.imageUrl] as const] : []; }));
  const wanted = new Map<string, { url: string; name: string | null; brand: string | null; color: string | null }>();
  for (const product of products ?? sources.map((s) => ({ url: s.url, name: null, brand: null, color: null }))) {
    const url = shopUrl(product.url);
    const key = url && pageKey(url).page;
    if (key && !wanted.has(key) && !input.without.includes(key)) wanted.set(key, { ...product, url: withoutTracking(url) });
  }
  const found = await inGroups([...wanted].slice(0, SEARCH_LIMITS.read), PAGES, async ([key, hit]): Promise<Candidate | null> => {
    const open = { match: null, reason: null } as const;
    try {
      const shop = await readShop(hit.url, null, policy);
      const name = shop.name ?? hit.name;
      return name ? { url: hit.url, name, brand: shop.brand ?? hit.brand, color: shop.color ?? hit.color, priceCents: shop.priceCents, imageUrl: shop.imageUrls[0] ?? pictured.get(key) ?? null, ...open } : null;
    } catch (error) {
      if (!(error instanceof ShopError)) throw error;
      const shut = error.code === "blocked" || error.code === "unreachable";
      const name = hit.name ?? known.get(key)?.slice(0, 80);
      // Only https: the address is fetched by this server later on.
      const imageUrl = shopUrl(pictured.get(key) ?? "");
      return name && ((shut && known.has(key)) || (imageUrl && error.code !== "missing")) ? { url: hit.url, name, brand: hit.brand, color: hit.color, priceCents: null, imageUrl, ...open } : null;
    }
  });
  return found.filter((c) => c !== null);
}

/** Null when `itemId` is no garment of this person. `wanted`: something to buy, not a piece they own. The same question within a week is answered from what was found. */
export async function searchProducts(userId: string, { query, itemId, wanted = false }: { query: string; itemId: string | null; wanted?: boolean }, policy: AddressPolicy = publicOnly): Promise<SearchResult | null> {
  const words = query.trim().replace(/\s+/g, " ");
  const start = await runAsUser(userId, async (tx) => {
    await getProfile(tx, userId);
    const ai = await readAiSettings(tx, userId);
    if (!ai?.productSearch) throw new AiError("search_unsupported");
    if (itemId && !(await tx.$count(items, eq(items.id, itemId)))) return null;
    const options = `${ai.searchCountry}${ai.searchUsed ? "+used" : ""}${wanted ? "+wanted" : ""}`;
    const earlier = await tx.select().from(productSearches).orderBy(desc(productSearches.createdAt)).limit(200);
    const about = earlier.filter((s) => (itemId ? s.itemId === itemId : s.itemId === null && s.query.toLowerCase() === words.toLowerCase()));
    const oldest = Date.now() - SEARCH_LIMITS.reuseDays * 86_400_000;
    const again = about.find((s) => !s.rejected && ranked(s.candidates).length && s.options === options && s.query.toLowerCase() === words.toLowerCase() && s.createdAt.getTime() > oldest);
    const refused = about.flatMap((s) => s.candidates.filter((c) => s.rejected || c.match === "different"));
    return { ai, options, again, without: [...new Set(refused.map((c) => pageKey(c.url).page))].slice(0, 30) };
  });
  if (!start) return null;
  // Also for a stored result: its pictures are fetched again.
  await consumeAiLimit(userId, "pictures");
  const { ai, options, again, without } = start;
  const candidates = again?.candidates ?? (await search(userId, { query: words, country: ai.searchCountry, used: ai.searchUsed, wanted, without }, policy));
  const id = again?.id ?? (await runAsUser(userId, async (tx) => {
    await tx.delete(productSearches).where(lt(productSearches.createdAt, sql`now() - make_interval(days => ${KEEP_DAYS})`));
    // The garment may have been deleted while the search ran.
    const kept = itemId && (await tx.$count(items, eq(items.id, itemId))) ? itemId : null;
    const [row] = await tx.insert(productSearches).values({ userId, itemId: kept, query: words, options, candidates }).returning({ id: productSearches.id });
    return row.id;
  }));
  return { id, candidates: await inGroups(ranked(candidates), PICTURES, (c) => view(c, policy)) };
}

/** Puts the pictures of the best results next to the person's photo. One request, and none when this photo was compared before. Null: no such search. */
export async function compareProducts(userId: string, searchId: string, loadPhoto: () => Promise<{ data: Buffer; crop: Crop | null } | null>, policy: AddressPolicy = publicOnly): Promise<Pick<Candidate, "url" | "match" | "reason">[] | null> {
  const [row] = await runAsUser(userId, (tx) => tx.select().from(productSearches).where(eq(productSearches.id, searchId)));
  if (!row) return null;
  const answer = (list: Candidate[]) => list.map(({ url, match, reason }) => ({ url, match, reason }));
  await consumeAiLimit(userId, "pictures");
  const photo = await loadPhoto();
  if (!photo) return null;
  const print = createHash("sha256").update(photo.data).update(JSON.stringify(photo.crop)).digest("hex");
  if (row.comparedWith === print) return answer(row.candidates);
  const shown: { url: string; data: Buffer }[] = [];
  await inGroups(row.candidates.filter((c) => c.imageUrl).slice(0, SEARCH_LIMITS.compared), PICTURES, async (candidate) => {
    const data = (await picturesOf(candidate, policy))?.find((p) => p.variant === "card")?.data;
    if (data) shown.push({ url: candidate.url, data });
  });
  if (!shown.length) return answer(row.candidates);
  const sheet = await comparisonSheet([[photo, ...shown.map(({ data }) => ({ data, crop: null }))]], 320);
  const verdicts = await judgeProducts(userId, { sheet, candidates: shown.length });
  const candidates = row.candidates.map((candidate): Candidate => {
    const place = shown.findIndex((s) => s.url === candidate.url) + 1;
    const verdict = place ? verdicts.find((v) => v.number === place) : undefined;
    return { ...candidate, match: verdict?.match ?? null, reason: verdict?.reason || null };
  });
  await runAsUser(userId, (tx) => tx.update(productSearches).set({ candidates, comparedWith: print }).where(eq(productSearches.id, searchId)));
  return answer(candidates);
}

/** The person's own photo of the garment, as the comparison needs it. */
export async function itemPhoto(userId: string, itemId: string): Promise<{ data: Buffer; crop: Crop | null } | null> {
  const [row] = await runAsUser(userId, (tx) => tx.select({ crop: items.crop }).from(items).where(eq(items.id, itemId)));
  const data = row && (await loadItemPhoto(userId, itemId));
  return data ? { data, crop: row.crop } : null;
}
export const sentPhoto = async (upload: Buffer) => ({ data: (await processPhoto(upload)).find((p) => p.variant === "full")!.data, crop: null });

/** "None of these": these pages are not offered for this garment again. */
export const rejectProducts = (tx: Tx, searchId: string) => tx.update(productSearches).set({ rejected: true }).where(and(eq(productSearches.id, searchId), eq(productSearches.rejected, false)));
