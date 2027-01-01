import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addressPolicy } from "@/lib/ai/address-policy";
import { runOneJob, enqueueAnalysis } from "@/lib/ai/analysis-worker";
import { loadProviderAccess, saveAiSettings } from "@/lib/ai/credentials";
import { AI_LIMITS, consumeAiLimit } from "@/lib/ai/limits";
import { itemAnalysisSchema } from "@/lib/ai/schemas";
import { hashToken, newToken, registerAccount, setupIsOpen } from "@/lib/auth/register";
import { authPool } from "@/lib/db/pools";
import { dailyExclusions, items, media, wearLog } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { processPhoto } from "@/lib/media/process";
import { drainDeletedFiles, readVariant, storePictures } from "@/lib/media/store";
import { connectProduct, createItemFromPhoto, deleteItem, foundItemSchema, shopFactsSchema, itemEditSchema, setAvailability, updateItem } from "@/lib/server/items";
import { swapPiece, undoSwap, undoWear, wearLook } from "@/lib/server/day-commands";
import { lookUpShop } from "@/lib/shop/look-up";
import { openPolicy } from "../unit/ai/open-policy";
import { MOCK_ANALYSIS } from "../support/mock-provider";
import { asAdmin, createTestItem, createTestUser } from "../support/users";

const photo = (color = "#336644") => sharp({ create: { width: 300, height: 400, channels: 3, background: color } }).jpeg().toBuffer();
const account = (email: string) => ({ name: "T", email, password: "correct horse battery" });

describe("registration", () => {
  it("lets the setup code open exactly one account, also when ten arrive together", async () => {
    expect((await registerAccount({ ...account("x@t.test"), admission: { kind: "setup", code: "wrong" } })).ok).toBe(false);
    const all = await Promise.all(Array.from({ length: 10 }, (_, i) => registerAccount({ ...account(`s${i}@t.test`), admission: { kind: "setup", code: process.env.SETUP_TOKEN! } })));
    expect(all.filter((r) => r.ok)).toHaveLength(1);
    expect(await setupIsOpen()).toBe(false);
  });

  it("keeps an invitation usable when the account could not be created", async () => {
    const { rows: [host] } = await authPool().query(`SELECT id, email FROM auth."user" WHERE role = 'operator'`);
    const token = newToken();
    await authPool().query(`INSERT INTO auth.invitation (token_hash, created_by, expires_at) VALUES ($1, $2, now() + interval '1 day')`, [hashToken(token), host.id]);
    const admission = { kind: "invitation" as const, token };
    expect(await registerAccount({ ...account(host.email), admission })).toEqual({ ok: false, error: "email_taken" });
    const both = await Promise.all(["i1@t.test", "i2@t.test"].map((e) => registerAccount({ ...account(e), admission })));
    expect(both.filter((r) => r.ok)).toHaveLength(1);
  });
});

async function wardrobe() {
  const user = await createTestUser();
  const add = (category: "top" | "pants" | "shoes") => createTestItem(user, { category, layer: category === "top" ? "base" : null });
  const [top, pants, shoes, otherShoes] = [await add("top"), await add("pants"), await add("shoes"), await add("shoes")];
  return { user, top, pants, shoes, otherShoes, look: [top, pants, shoes] };
}

describe("the day", () => {
  it("counts a look once, however often and from wherever it is confirmed", async () => {
    const { user, look } = await wardrobe();
    const answers = await Promise.all(Array.from({ length: 8 }, () => runAsUser(user, (tx) => wearLook(tx, user, { choice: "today", itemIds: look }))));
    expect(new Set(answers.map((r) => r.ok && r.wearId)).size).toBe(1);
    expect(await runAsUser(user, (tx) => tx.select().from(wearLog))).toHaveLength(1);
    await runAsUser(user, (tx) => undoWear(tx, (answers[0] as { wearId: string }).wearId));
    expect(await runAsUser(user, (tx) => tx.select().from(wearLog))).toHaveLength(0);
  });

  it("never records a garment that another device lends at the same moment", async () => {
    for (let round = 0; round < 25; round++) {
      const { user, look, shoes } = await wardrobe();
      const [worn] = await Promise.all([
        runAsUser(user, (tx) => wearLook(tx, user, { choice: "today", itemIds: look })),
        runAsUser(user, (tx) => setAvailability(tx, shoes, "lent")),
      ]);
      // Whatever came first: an entry exists exactly when the person was told so, and a later try is refused.
      expect(await runAsUser(user, (tx) => tx.select().from(wearLog))).toHaveLength(worn.ok ? 1 : 0);
      expect(await runAsUser(user, (tx) => wearLook(tx, user, { choice: "today", itemIds: look }))).toMatchObject({ ok: false });
    }
  });

  it("restores look and preference together, or neither", async () => {
    const { user, look, shoes, otherShoes } = await wardrobe();
    const swap = await runAsUser(user, (tx) => swapPiece(tx, user, { choice: "today", itemIds: look, outId: shoes, notToday: true, acceptMore: false }));
    expect(swap.ok && swap.look.pieces.map((p) => p.id)).toContain(otherShoes);
    const excluded = () => runAsUser(user, (tx) => tx.select().from(dailyExclusions));
    await runAsUser(user, (tx) => setAvailability(tx, shoes, "laundry"));
    expect(await runAsUser(user, (tx) => undoSwap(tx, user, { choice: "today", itemIds: look, releaseId: shoes }))).toMatchObject({ ok: false });
    expect(await excluded()).toHaveLength(1);
    await runAsUser(user, (tx) => setAvailability(tx, shoes, "available"));
    expect((await runAsUser(user, (tx) => undoSwap(tx, user, { choice: "today", itemIds: look, releaseId: shoes }))).ok).toBe(true);
    expect(await excluded()).toHaveLength(0);
  });

  it("refuses looks with garments of another person", async () => {
    const [a, b] = [await wardrobe(), await wardrobe()];
    const result = await runAsUser(a.user, (tx) => wearLook(tx, a.user, { choice: "today", itemIds: [a.top, a.pants, b.shoes] }));
    expect(result.ok).toBe(false);
  });
});

describe("photos on disk", () => {
  const files = async () => (await readdir(process.env.MEDIA_ROOT!)).sort();

  it("are unreadable on disk, private, and detect every change", async () => {
    const [a, b] = [await createTestUser(), await createTestUser()];
    const item = await createTestItem(a);
    const before = await files();
    await storePictures(a, await processPhoto(await photo()), async () => ({ owner: { itemId: item }, result: null }));
    const [{ id }] = await runAsUser(a, (tx) => tx.select({ id: media.id }).from(media));
    expect((await readVariant(a, id, "card"))?.data.subarray(8, 12).toString()).toBe("WEBP");
    expect(await readVariant(b, id, "card")).toBeNull();
    const added = (await files()).filter((f) => !before.includes(f));
    expect(added).toHaveLength(3);
    for (const name of added) {
      const file = path.join(process.env.MEDIA_ROOT!, name);
      const content = await readFile(file);
      expect(content.includes("WEBP")).toBe(false);
      content[content.length - 1] ^= 1;
      await writeFile(file, content);
    }
    await expect(readVariant(a, id, "card")).rejects.toThrow();
  });

  it("leave nothing behind when the database refuses, and disappear with the garment", async () => {
    const user = await createTestUser();
    const before = await files();
    await expect(storePictures(user, await processPhoto(await photo()), async () => { throw new Error("no"); })).rejects.toThrow("no");
    expect(await files()).toEqual(before);
    const input = { uploadKey: crypto.randomUUID(), category: "top" as const, photo: await photo() };
    const [first, again] = [await createItemFromPhoto(user, input), await createItemFromPhoto(user, input)];
    expect(again.itemId).toBe(first.itemId);
    expect((await files()).length).toBe(before.length + 3);
    await runAsUser(user, (tx) => deleteItem(tx, first.itemId));
    await drainDeletedFiles();
    expect(await files()).toEqual(before);
  });
});

describe("AI key and analysis", () => {
  const settings = { baseUrl: "https://ai.example.test/v1", visionModel: "v", textModel: "t", imageModel: "", rerankEnabled: false, looksPhotos: false, productSearch: true, searchUsed: false, searchCountry: "DE" };

  it("binds the key to person and address, and drops it when the address changes", async () => {
    const [a, b] = [await createTestUser(), await createTestUser()];
    for (const user of [a, b]) await runAsUser(user, (tx) => saveAiSettings(tx, user, { ...settings, apiKey: `sk-of-${user}` }));
    expect((await runAsUser(a, (tx) => loadProviderAccess(tx, a)))?.apiKey).toBe(`sk-of-${a}`);
    const stored = await asAdmin((c) => c.query("SELECT * FROM app.ai_credentials WHERE user_id = $1", [a]));
    expect(JSON.stringify(stored.rows) + stored.rows[0].ciphertext.toString("latin1")).not.toContain(`sk-of-${a}`);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    // Somebody with table access copies A's row onto B, or points A's settings at another server.
    await asAdmin((c) => c.query(`UPDATE app.ai_credentials b SET ciphertext = a.ciphertext, iv = a.iv, auth_tag = a.auth_tag FROM app.ai_credentials a WHERE a.user_id = $1 AND b.user_id = $2`, [a, b]));
    await expect(runAsUser(b, (tx) => loadProviderAccess(tx, b))).rejects.toMatchObject({ code: "unauthorized" });
    quiet.mockRestore();
    const moved = await runAsUser(a, (tx) => saveAiSettings(tx, a, { ...settings, baseUrl: "https://other.example.test/v1" }));
    expect(moved).toMatchObject({ hasKey: false, keyLast4: null });
    expect((await runAsUser(a, (tx) => loadProviderAccess(tx, a)))?.apiKey).toBeNull();
  });

  it("lets exactly the allowed number of parallel actions through", async () => {
    const user = await createTestUser();
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => consumeAiLimit(user, "rating")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(AI_LIMITS.rating.hour);
  });

  const analysis = itemAnalysisSchema.parse(MOCK_ANALYSIS);
  const read = async (user: string, id: string) => (await runAsUser(user, (tx) => tx.select().from(items).where(eq(items.id, id))))[0];

  it("keeps a correction made while the analysis was still running", async () => {
    const user = await createTestUser();
    const id = await createTestItem(user);
    await runAsUser(user, (tx) => saveAiSettings(tx, user, settings));
    expect(await runAsUser(user, (tx) => enqueueAnalysis(tx, user, id))).toBe("queued");
    await runOneJob({
      loadItemPhoto: async () => Buffer.from("x"),
      analyze: async () => {
        const current = await read(user, id);
        await runAsUser(user, (tx) => updateItem(tx, id, itemEditSchema.parse({ ...current, name: "", colorName: "Bordeaux", colorHex: "#5a1020" })));
        return analysis;
      },
    });
    const item = await read(user, id);
    expect(item).toMatchObject({ colorName: "burgundy", colorHex: "#5a1020", material: "wool", analysisStatus: "done" });
  });

  it("throws away the late answer of a worker that lost its lease or its garment", async () => {
    const user = await createTestUser();
    const id = await createTestItem(user);
    await runAsUser(user, (tx) => saveAiSettings(tx, user, settings));
    await runAsUser(user, (tx) => enqueueAnalysis(tx, user, id));
    const loadItemPhoto = async () => Buffer.from("x");
    let calls = 0;
    await runOneJob({
      loadItemPhoto,
      analyze: async () => {
        await asAdmin((c) => c.query("UPDATE app.analysis_jobs SET lease_until = now() - interval '1 second' WHERE item_id = $1", [id]));
        await runOneJob({ loadItemPhoto, analyze: async () => { calls++; return { ...analysis, material: { value: "Baumwolle", certainty: "recognized" } }; } });
        return analysis;
      },
    });
    expect(calls).toBe(1);
    expect((await read(user, id)).material).toBe("Baumwolle");

    await runAsUser(user, (tx) => enqueueAnalysis(tx, user, id));
    await runOneJob({ loadItemPhoto, analyze: async () => { await runAsUser(user, (tx) => deleteItem(tx, id)); return analysis; } });
    expect(await read(user, id)).toBeUndefined();
  });
});

describe("garments from an outfit photo", () => {
  const read = async (user: string, id: string) => (await runAsUser(user, (tx) => tx.select().from(items).where(eq(items.id, id))))[0];
  const decided = { analysis: MOCK_ANALYSIS, name: "", layer: "mid", subcategory: "Strickpullover", material: "Wolle", brand: "", shopUrl: "", priceCents: null };

  it("stores the finding once, without a second analysis, and marks only corrections as confirmed", async () => {
    const user = await createTestUser();
    const found = foundItemSchema.parse({ ...decided, material: "Baumwolle", brand: "Laufgut", shopUrl: "shop.example/p/1#top", priceCents: 4995 });
    const input = { uploadKey: crypto.randomUUID(), category: "top" as const, photo: await photo(), found };
    const [first, second] = [await createItemFromPhoto(user, input), await createItemFromPhoto(user, input)];
    expect(second.itemId).toBe(first.itemId);
    const item = await read(user, first.itemId);
    expect(item).toMatchObject({ brand: "Laufgut", shopUrl: "https://shop.example/p/1", priceCents: 4995, material: "cotton", colorName: "dark_green", layer: "mid", analysisStatus: "done" });
    expect(item.provenance).toMatchObject({ material: "confirmed", subcategory: "recognized", color: "recognized", warmth: "estimated" });
    await runAsUser(user, (tx) => updateItem(tx, item.id, itemEditSchema.parse({ ...item, brand: "", shopUrl: null })));
    expect(await read(user, item.id)).toMatchObject({ brand: null, shopUrl: null });
  });

  it("forgets what the person emptied and follows a corrected category", async () => {
    const user = await createTestUser();
    const { itemId } = await createItemFromPhoto(user, { uploadKey: crypto.randomUUID(), category: "outerwear", photo: await photo(), found: foundItemSchema.parse({ ...decided, subcategory: "" }) });
    const item = await read(user, itemId);
    expect(item).toMatchObject({ category: "outerwear", layer: null, subcategory: null });
    expect(item.provenance).not.toHaveProperty("subcategory");
    expect(item.provenance).not.toHaveProperty("layer");
  });

  const product = { name: "Hoodie Cursed", sku: "PS-1", gtin: null, color: "Schwarz", priceCents: 5990 };
  const facts = shopFactsSchema.parse({ name: "Hoodie Cursed", brand: "Bandshop", material: "Baumwolle", shopUrl: "https://shop.example/p/9", product });

  it("creates a garment from a shop link and keeps the shop price apart from what was paid", async () => {
    const user = await createTestUser();
    const found = foundItemSchema.parse({ name: "Hoodie Cursed", layer: null, subcategory: null, material: "Baumwolle", brand: "Bandshop", size: "L", shopUrl: "shop.example/p/9", product, priceCents: null });
    const { itemId, analysis } = await createItemFromPhoto(user, { uploadKey: crypto.randomUUID(), category: "top", photo: await photo(), found });
    const item = await read(user, itemId);
    expect(analysis).toBe("not_configured");
    expect(item).toMatchObject({ priceCents: null, size: "L", colorName: "black", analysisStatus: "none", product: { ...product, readAt: expect.any(String) } });
    // The layer is still for the analysis to find out.
    expect(item.provenance).toEqual({ material: "confirmed", color: "confirmed" });
    // Another link makes the old facts wrong.
    await runAsUser(user, (tx) => updateItem(tx, itemId, itemEditSchema.parse({ ...item, shopUrl: "https://shop.example/p/10" })));
    expect((await read(user, itemId)).product).toBeNull();
  });

  it("adds shop facts only where the person has not decided, and swaps the picture whole", async () => {
    const user = await createTestUser();
    const { itemId } = await createItemFromPhoto(user, { uploadKey: crypto.randomUUID(), category: "top", photo: await photo(), found: foundItemSchema.parse({ ...decided, name: "Mein Hoodie", material: "Leinen" }) });
    const [before] = await runAsUser(user, (tx) => tx.select().from(media).where(eq(media.itemId, itemId)));
    expect(await connectProduct(user, itemId, facts, null)).toBe(true);
    expect(await read(user, itemId)).toMatchObject({ name: "Mein Hoodie", brand: "Bandshop", material: "linen", colorName: "dark_green", priceCents: null, shopUrl: "https://shop.example/p/9", product });
    expect(await connectProduct(user, itemId, { ...facts, product: null }, await photo("#101010"))).toBe(true);
    const pictures = await runAsUser(user, (tx) => tx.select().from(media).where(eq(media.itemId, itemId)));
    expect(pictures).toHaveLength(1);
    expect(pictures[0].id).not.toBe(before.id);
    expect((await read(user, itemId)).product).toMatchObject(product);
  });

  it("does not touch the garment of someone else, with or without a picture", async () => {
    const [owner, stranger] = [await createTestUser(), await createTestUser()];
    const { itemId } = await createItemFromPhoto(owner, { uploadKey: crypto.randomUUID(), category: "top", photo: await photo() });
    expect(await connectProduct(stranger, itemId, facts, null)).toBe(false);
    expect(await connectProduct(stranger, itemId, facts, await photo())).toBe(false);
    expect(await read(owner, itemId)).toMatchObject({ shopUrl: null, brand: null, product: null });
    expect(await runAsUser(owner, (tx) => tx.select().from(media).where(eq(media.itemId, itemId)))).toHaveLength(1);
  });

  it("refuses links that are no shop page", () => {
    for (const shopUrl of ["javascript:alert(1)", "data:text/html,x", "https://u:p@shop.example/", "https://shop.example:8443/", "http://localhost/"]) {
      expect(foundItemSchema.safeParse({ ...decided, shopUrl }).success, shopUrl).toBe(false);
      expect(itemEditSchema.shape.shopUrl.safeParse(shopUrl).success, shopUrl).toBe(false);
    }
  });
});

describe("shop pages", () => {
  const pages: Record<string, { status?: number; type?: string; body?: string | Buffer; to?: string }> = {};
  let port = 0;
  const server = createServer((request, response) => {
    const page = pages[request.url!] ?? { status: 404 };
    response.writeHead(page.status ?? 200, { "content-type": page.type ?? "text/html", ...(page.to && { location: page.to }) });
    response.end(page.body);
  });
  beforeAll(async () => {
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    port = (server.address() as AddressInfo).port;
    // Pictures are only loaded over https, which this plain server cannot offer; the page facts are what counts here.
    pages["/p"] = { body: '<meta property="og:type" content="product"><meta property="og:title" content="Strickpullover"><meta property="og:image" content="/p.jpg">' };
    pages["/old"] = { status: 301, to: "/p" };
    pages["/loop"] = { status: 302, to: "/loop" };
    pages["/inside"] = { status: 302, to: "http://169.254.169.254/latest/meta-data" };
    pages["/closed"] = { status: 403, body: "no" };
    pages["/blank"] = { body: "<h1>Nur Text</h1>" };
    pages["/pin"] = { body: '<meta property="og:type" content="website"><meta property="og:title" content="Herbstlook"><meta property="og:image" content="/look.jpg">' };
    pages["/look.jpg"] = { type: "image/jpeg", body: await photo() };
    pages["/broken.jpg"] = { type: "image/jpeg", body: "no picture" };
  });
  afterAll(() => new Promise((done) => server.close(done)));
  const ask = async (path: string, policy = openPolicy, anyPage = false) => lookUpShop(await createTestUser(), `http://127.0.0.1:${port}${path}`, { anyPage }, policy);

  it("follows a moved page and reports each failure in its own words", async () => {
    expect(await ask("/old")).toMatchObject({ name: "Strickpullover", pictures: [] });
    await expect(ask("/closed")).rejects.toMatchObject({ code: "blocked" });
    await expect(ask("/gone")).rejects.toMatchObject({ code: "missing" });
    await expect(ask("/blank")).rejects.toMatchObject({ code: "empty" });
    await expect(ask("/loop")).rejects.toMatchObject({ code: "unreachable" });
  });

  it("takes the picture of any page, or a picture itself, only when a look is wanted and not a product", async () => {
    await expect(ask("/pin")).rejects.toMatchObject({ code: "empty" });
    expect(await ask("/pin", openPolicy, true)).toMatchObject({ name: "Herbstlook", pictures: [] });
    await expect(ask("/look.jpg")).rejects.toMatchObject({ code: "empty" });
    expect(await ask("/look.jpg", openPolicy, true)).toMatchObject({ name: null, pictures: [expect.any(String)], variants: [] });
    for (const nothing of ["/blank", "/broken.jpg"]) await expect(ask(nothing, openPolicy, true), nothing).rejects.toMatchObject({ code: "empty" });
  });

  it("never reaches the inside of the network, not directly and not through a redirect", async () => {
    const { permits } = addressPolicy([]);
    const onlyThisServer = { ...openPolicy, permits: (address: string, released: boolean) => address === "127.0.0.1" || permits(address, released) };
    for (const anyPage of [false, true]) await expect(ask("/inside", onlyThisServer, anyPage)).rejects.toMatchObject({ code: "unreachable" });
    const user = await createTestUser();
    for (const url of ["https://127.0.0.1/", "https://10.0.0.5/", "https://[::1]/", "https://169.254.169.254/", "http://example.com/"]) {
      await expect(lookUpShop(user, url), url).rejects.toMatchObject({ code: "unreachable" });
    }
  });
});
