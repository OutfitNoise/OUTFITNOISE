import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { recordTokens, tokensUsed } from "@/lib/ai/limits";
import { findProducts, judgeProducts } from "@/lib/ai/tasks";
import { aiSettings, items, productSearches } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { processPhoto } from "@/lib/media/process";
import { compareProducts, itemPhoto, rejectProducts, searchProducts, sentPhoto } from "@/lib/server/product-search";
import { fetchPictures, readShop, ShopError } from "@/lib/shop/look-up";
import { createTestItem, createTestUser } from "../support/users";

vi.mock("@/lib/ai/tasks", () => ({ findProducts: vi.fn(), judgeProducts: vi.fn() }));
vi.mock("@/lib/shop/look-up", async (original) => ({ ...(await original<typeof import("@/lib/shop/look-up")>()), readShop: vi.fn(), fetchPictures: vi.fn() }));

const url = (name: string) => `https://shop.example/${name}`;
const hit = (name: string) => ({ url: `${url(name)}?utm_source=openai`, name: `Modell ${name}`, brand: null, color: null });
const shop = (name: string) => ({ name: `Shop ${name}`, brand: "Bandshop", material: null, priceCents: 5990, color: "Schwarz", sku: null, gtin: null, imageUrls: [`https://cdn.example/${name}.jpg`], variants: [] });
let photo: Buffer, other: Buffer;
let a: string, b: string;
beforeAll(async () => {
  const plain = (background: string) => sharp({ create: { width: 300, height: 400, channels: 3, background } }).jpeg().toBuffer();
  [photo, other] = [await plain("#333333"), await plain("#aa3333")];
});
beforeEach(async () => {
  [a, b] = [await createTestUser(), await createTestUser()];
  for (const user of [a, b]) await runAsUser(user, (tx) => tx.insert(aiSettings).values({ userId: user, baseUrl: "https://api.openai.com/v1", textModel: "m", visionModel: "m" }));
  const pictures = await processPhoto(photo);
  vi.mocked(fetchPictures).mockReset().mockResolvedValue(pictures);
  vi.mocked(readShop).mockReset().mockImplementation(async (page) => {
    const name = new URL(page).pathname.slice(1);
    if (name === "erfunden") throw new ShopError("missing");
    if (name.startsWith("zu")) throw new ShopError("blocked");
    return shop(name);
  });
  vi.mocked(findProducts).mockReset().mockResolvedValue({ products: ["a", "erfunden", "zu", "zu-geraten", "b"].map(hit), sources: [{ url: url("zu"), title: "Titel" }], images: [] });
  vi.mocked(judgeProducts).mockReset().mockResolvedValue([]);
});
const search = (query = "Bandshop Hoodie", itemId: string | null = null, user = a) => searchProducts(user, { query, itemId });
const rows = (user = a) => runAsUser(user, (tx) => tx.select().from(productSearches));

describe("searchProducts", () => {
  it("keeps only pages this server could read or the search tool itself named", async () => {
    const found = (await search())!;
    expect(found.candidates.map((c) => [c.url, c.name, c.priceCents])).toEqual([[url("a"), "Shop a", 5990], [url("zu"), "Modell zu", null], [url("b"), "Shop b", 5990]]);
    expect(found.candidates[0]).toMatchObject({ host: "shop.example", match: null, picture: expect.any(String) });
    // Addresses of pictures stay on the server.
    expect(JSON.stringify(found)).not.toContain("cdn.example");
  });
  it("takes an empty answer seriously, but uses the named pages when the answer is unreadable", async () => {
    const sources = [{ url: url("a"), title: null }];
    vi.mocked(findProducts).mockResolvedValueOnce({ products: [], sources, images: [] });
    expect((await search("eins"))!.candidates).toEqual([]);
    vi.mocked(findProducts).mockResolvedValueOnce({ products: null, sources, images: [] });
    expect((await search("zwei"))!.candidates.map((c) => c.name)).toEqual(["Shop a"]);
  });
  it("answers the same question from what was found, for this person only", async () => {
    const first = (await search())!;
    expect((await search("  bandshop   HOODIE "))!.id).toBe(first.id);
    expect(findProducts).toHaveBeenCalledTimes(1);
    await search("Bandshop Hoodie", null, b);
    expect(findProducts).toHaveBeenCalledTimes(2);
    expect(await rows(b)).toHaveLength(1);
    // Another region is another question.
    await runAsUser(a, (tx) => tx.update(aiSettings).set({ searchCountry: "CH" }));
    await search();
    expect(vi.mocked(findProducts).mock.lastCall![1]).toMatchObject({ country: "CH", used: false });
  });
  it("never offers refused pages for this garment again", async () => {
    const itemId = await createTestItem(a, {});
    const first = (await search("Hoodie", itemId))!;
    await runAsUser(b, (tx) => rejectProducts(tx, first.id));
    expect((await rows())[0].rejected).toBe(false);
    await runAsUser(a, (tx) => rejectProducts(tx, first.id));
    const second = (await search("Hoodie", itemId))!;
    expect(second.candidates).toEqual([]);
    expect(vi.mocked(findProducts).mock.lastCall![1].without).toContain("shop.example/a");
  });
  it("refuses foreign garments and a search that is switched off, without asking the provider", async () => {
    expect(await search("Hoodie", await createTestItem(b, {}))).toBeNull();
    await runAsUser(a, (tx) => tx.update(aiSettings).set({ productSearch: false }));
    await expect(search()).rejects.toMatchObject({ code: "search_unsupported" });
    expect(findProducts).not.toHaveBeenCalled();
  });
});

describe("compareProducts", () => {
  it("compares one photo once, puts the best first and drops what is something else", async () => {
    const { id } = (await search())!;
    vi.mocked(judgeProducts).mockResolvedValue([{ number: 2, match: "same", reason: "Gleicher Rückenprint." }, { number: 1, match: "different", reason: "Anderer Schnitt." }, { number: 9, match: "same", reason: "Gibt es nicht." }]);
    const verdicts = await compareProducts(a, id, await sentPhoto(photo));
    expect(verdicts!.map((v) => v.match).sort()).toEqual(["different", "same", null].sort());
    await compareProducts(a, id, await sentPhoto(photo));
    expect(judgeProducts).toHaveBeenCalledTimes(1);
    await compareProducts(a, id, await sentPhoto(other));
    expect(judgeProducts).toHaveBeenCalledTimes(2);
    const again = (await search())!;
    expect(again.candidates).toHaveLength(2);
    expect(again.candidates[0]).toMatchObject({ match: "same", reason: "Gleicher Rückenprint." });
  });
  it("knows neither searches nor photos of other people", async () => {
    const { id } = (await search())!;
    expect(await compareProducts(b, id, await sentPhoto(photo))).toBeNull();
    expect(await compareProducts(a, randomUUID(), await sentPhoto(photo))).toBeNull();
    expect(await itemPhoto(b, await createTestItem(a, {}))).toBeNull();
    expect(judgeProducts).not.toHaveBeenCalled();
  });
  it("goes with the garment", async () => {
    const itemId = await createTestItem(a, {});
    await search("Hoodie", itemId);
    await runAsUser(a, (tx) => tx.delete(items).where(eq(items.id, itemId)));
    expect(await rows()).toEqual([]);
  });
});

it("counts web searches next to the tokens", async () => {
  await recordTokens(a, 10, 5, 2);
  await recordTokens(a, 1, 1);
  expect(await runAsUser(a, (tx) => tokensUsed(tx))).toEqual({ input: 11, output: 6, searches: 2 });
});
