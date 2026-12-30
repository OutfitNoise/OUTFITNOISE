import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AiError } from "@/lib/ai/errors";
import { recordTokens, tokensUsed } from "@/lib/ai/limits";
import { ratingAnswerSchema } from "@/lib/ai/schemas";
import { compareGarments, rateOutfit } from "@/lib/ai/tasks";
import { items, memories, sightings } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { CRITERIA } from "@/lib/domain/rating";
import { processPhoto } from "@/lib/media/process";
import { storePictures } from "@/lib/media/store";
import { createRating, wornByRating } from "@/lib/server/ratings";
import { saveAnswers } from "@/lib/server/style";
import { getProfile, localDay } from "@/lib/server/profile";
import { loadWardrobe } from "@/lib/server/wardrobe";
import { wearHistory } from "@/lib/server/outfits";
import { wearLook } from "@/lib/server/day-commands";
import { compareOpen, comparePictures, decide, recordWorn, questionsSchema, type Decision } from "@/lib/server/wardrobe-check";
import { MOCK_SCAN } from "../support/mock-provider";
import { createTestItem, createTestUser } from "../support/users";

vi.mock("@/lib/ai/tasks", () => ({ rateOutfit: vi.fn(), compareGarments: vi.fn() }));
vi.mock("@/lib/ai/client", () => ({ getUserAiClient: async () => ({ baseUrl: "https://ai.example/v1", model: () => ({}) }) }));

const criterion = { score: 7, note: "gut" };
const answer = (change: object = {}) => ratingAnswerSchema.parse({
  overall: 7, summary: "Ruhig.", criteria: Object.fromEntries(CRITERIA.map((id) => [id, criterion])), strengths: [], changes: [], alternative: null, shopping: "Ein Gürtel.",
  garments: MOCK_SCAN.garments, ...change,
});
const swap = (inItemId: string, outGarment: number | null = null) => ({ text: `Tausch ${inItemId}`, kind: "swap", outGarment, inItemId });
const pullover = { layer: "mid", subcategory: "Strickpullover", colorName: "off_white", colorHex: "#eee8da", pattern: "plain", length: "regular" } as const;

let photo: Buffer;
let a: string, b: string;
beforeAll(async () => { photo = await sharp({ create: { width: 300, height: 400, channels: 3, background: "#cccccc" } }).jpeg().toBuffer(); });
beforeEach(async () => {
  [a, b] = [await createTestUser(), await createTestUser()];
  vi.mocked(rateOutfit).mockReset().mockResolvedValue(answer());
  vi.mocked(compareGarments).mockReset().mockResolvedValue([]);
});
const as = <T>(user: string, work: (tx: Tx) => Promise<T>) => runAsUser(user, work);
const rate = (user = a, requestKey = randomUUID()) => createRating(user, { requestKey, occasion: "casual", keepPhoto: false, photo });
const say = (ratingId: string, decision: Decision["decision"], itemId: string | null = null, index = 0, user = a) =>
  as(user, (tx) => decide(tx, user, { ratingId, index, decision, itemId }));
const addPicture = async (itemId: string) => storePictures(a, await processPhoto(photo), async () => ({ owner: { itemId }, result: null }));
const seen = (user = a) => as(user, (tx) => tx.select().from(sightings));

describe("rating", () => {
  it("takes profile and memory along, holds body data back and drops garments that are not the person's own and free", async () => {
    const mine = await createTestItem(a, { category: "shoes", layer: null });
    const washed = await createTestItem(a, { category: "shoes", layer: null, availability: "laundry" });
    const foreign = await createTestItem(b, { category: "shoes", layer: null });
    await as(a, (tx) => saveAnswers(tx, a, { height: 181, styles: { Punk: "main" } }));
    await as(a, (tx) => tx.insert(memories).values({ userId: a, text: "Keine Shorts" }));
    vi.mocked(rateOutfit).mockResolvedValue(answer({ changes: [swap(foreign), swap(washed), swap(randomUUID()), swap(mine)], alternative: { itemIds: [mine], reason: "Nur Schuhe" } }));
    const { result } = await rate();
    expect(result!.changes.map((c) => c.inItemId)).toEqual([mine]);
    expect(result).toMatchObject({ alternative: null, shopping: null });
    const { context } = vi.mocked(rateOutfit).mock.lastCall![1];
    expect(context.options.map((g) => g.id)).toEqual([mine]);
    expect(context.remember).toEqual(["Keine Shorts"]);
    expect(JSON.stringify(context.profile)).toContain("Punk");
    // A random id can hold the same digits.
    expect(JSON.stringify(context).replaceAll(mine, "")).not.toContain("181");
  });
  it("creates no garment, and asks the provider once for one request key", async () => {
    const key = randomUUID();
    const [first, second] = [await rate(a, key), await rate(a, key)];
    expect(second.id).toBe(first.id);
    expect(rateOutfit).toHaveBeenCalledTimes(1);
    expect(await as(a, (tx) => tx.$count(items))).toBe(0);
    expect(first.result!.detections!.map((d) => d.status)).toEqual(["new_item", "new_item", "new_item"]);
  });
});

describe("wardrobe check", () => {
  it("asks first and recognises a confirmed garment on the next photo, until the person objects", async () => {
    const mine = await createTestItem(a, pullover);
    const first = await rate();
    expect(first.result!.detections![0]).toMatchObject({ status: "possible_match", itemId: null, candidateIds: [mine] });
    expect(await say(first.id, "owned", mine)).toBe(true);
    const second = await rate();
    expect(second.result!.detections![0]).toMatchObject({ status: "matched", itemId: mine });
    expect(await say(second.id, "reopen")).toBe(true);
    expect((await rate()).result!.detections![0]).toMatchObject({ status: "new_item", itemId: null });
    // Changing one's mind wins over the earlier no.
    expect(await say(second.id, "owned", mine)).toBe(true);
    expect((await rate()).result!.detections![0]).toMatchObject({ status: "matched", itemId: mine });
  });
  it("knows a garment that was added from the photo and no longer offers the one it was mistaken for", async () => {
    const other = await createTestItem(a, pullover);
    const first = await rate();
    const added = await createTestItem(a, pullover);
    expect(await say(first.id, "new", added)).toBe(true);
    expect((await rate()).result!.detections![0]).toMatchObject({ status: "matched", itemId: added, candidateIds: [added] });
    expect((await seen()).map((s) => [s.itemId, s.verdict]).sort()).toEqual([[added, "same"], [other, "other"]].sort());
    await as(a, (tx) => tx.delete(items).where(eq(items.id, added)));
    expect(await seen()).toHaveLength(1);
  });
  it("never asks again after that answer", async () => {
    const { id } = await rate();
    await say(id, "never", null, 2);
    expect((await rate()).result!.detections!.map((d) => d.status)).toEqual(["new_item", "new_item", "ignored"]);
  });
  it("keeps strangers out, in both directions", async () => {
    const foreign = await createTestItem(b, pullover);
    const { id } = await rate();
    expect(await say(id, "owned", foreign)).toBe(false);
    expect(await say(id, "skip", null, 0, b)).toBe(false);
    expect(await say(id, "skip", null, 40)).toBe(false);
    await expect(as(a, (tx) => tx.insert(sightings).values({ userId: a, itemId: foreign, verdict: "same", facts: {} as never }))).rejects.toThrow();
    await say(id, "never");
    expect(await seen(b)).toEqual([]);
  });
});

describe("worn after a rating", () => {
  const worn = (ratingId: string, day: string, itemIds: string[], user = a) => as(user, (tx) => recordWorn(tx, user, { ratingId, day, itemIds }));
  const piece = async (id: string) => (await as(a, loadWardrobe)).find((g) => g.id === id)!;
  /** Two garments of the same kind on one photo: no look of the app could hold them. */
  async function rated() {
    const [first, second] = [await createTestItem(a, pullover), await createTestItem(a, pullover)];
    const { id } = await rate();
    await say(id, "owned", first, 0);
    await say(id, "owned", second, 1);
    return { id, first, second };
  }

  it("records nothing by itself, then only the chosen garments on the chosen day", async () => {
    const { id, first, second } = await rated();
    expect(await piece(first)).toMatchObject({ wearCount: 0, lastWornOn: null });
    expect(await worn(id, "2026-01-02", [first, first])).toBe(true);
    expect(await piece(first)).toMatchObject({ wearCount: 1, lastWornOn: "2026-01-02" });
    expect(await piece(second)).toMatchObject({ wearCount: 0, lastWornOn: null });
    expect(await as(a, (tx) => wearHistory(tx, first))).toEqual(["2026-01-02"]);
    // The answer can be changed and taken back. It never counts twice.
    expect(await worn(id, "2026-01-05", [first, second])).toBe(true);
    expect(await piece(first)).toMatchObject({ wearCount: 1, lastWornOn: "2026-01-05" });
    expect((await as(a, wornByRating)).get(id)).toMatchObject({ day: "2026-01-05" });
    // "That is not mine" also ends the record of that garment.
    await say(id, "reopen", null, 0);
    expect(await piece(first)).toMatchObject({ wearCount: 0, lastWornOn: null });
    expect(await worn(id, "2026-01-05", [])).toBe(true);
    expect(await piece(second)).toMatchObject({ wearCount: 0 });
  });

  it("counts a day once when the look of the day holds the same garment", async () => {
    const { id, first } = await rated();
    const [pants, shoes] = [await createTestItem(a, { category: "pants", layer: null }), await createTestItem(a, { category: "shoes", layer: null })];
    const base = await createTestItem(a);
    expect(await as(a, (tx) => wearLook(tx, a, { choice: "today", itemIds: [base, first, pants, shoes] }))).toMatchObject({ ok: true });
    const today = await as(a, async (tx) => localDay((await getProfile(tx, a)).timezone));
    expect(await worn(id, today, [first])).toBe(true);
    expect(await piece(first)).toMatchObject({ wearCount: 1, lastWornOn: today });
  });

  it("refuses the future, garments that are not in the rating, and strangers", async () => {
    const { id, first } = await rated();
    const other = await createTestItem(a, pullover);
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    expect(await worn(id, tomorrow, [first])).toBe(false);
    expect(await worn(id, "2026-01-02", [first, other])).toBe(false);
    expect(await worn(id, "2026-01-02", [first], b)).toBe(false);
    expect(await worn(randomUUID(), "2026-01-02", [])).toBe(false);
    expect((await as(a, wornByRating)).size).toBe(0);
  });
});

describe("picture comparison", () => {
  it("asks once per rating, only about unclear garments, and leaves the decision to the person", async () => {
    const mine = await createTestItem(a, pullover);
    await addPicture(mine);
    const { id } = await rate();
    vi.mocked(compareGarments).mockResolvedValue([{ row: 1, same: 1, certain: true }, { row: 7, same: 1, certain: true }]);
    expect(await Promise.all([compareOpen(a, id, photo), compareOpen(a, id, photo)])).toEqual(expect.arrayContaining([true, false]));
    expect(compareGarments).toHaveBeenCalledTimes(1);
    expect(vi.mocked(compareGarments).mock.lastCall![1].candidates).toEqual([1]);
    const [row] = (await as(a, (tx) => tx.execute<{ result: { detections: object[] } }>("SELECT result FROM app.outfit_ratings"))).rows;
    expect(row.result.detections[0]).toMatchObject({ status: "possible_match", seen: "same", itemId: null });
  });
  it("costs nothing when nothing is unclear or the rating belongs to someone else", async () => {
    const { id } = await rate();
    expect(await compareOpen(a, id, photo)).toBe(false);
    expect(await compareOpen(b, id, photo)).toBe(false);
    expect(compareGarments).not.toHaveBeenCalled();
  });
  it("keeps the rating when the provider fails", async () => {
    await addPicture(await createTestItem(a, pullover));
    const { id } = await rate();
    vi.mocked(compareGarments).mockRejectedValue(new AiError("rate_limited"));
    await expect(compareOpen(a, id, photo)).rejects.toBeInstanceOf(AiError);
    const { rows } = await as(a, (tx) => tx.execute<{ status: string }>("SELECT status FROM app.outfit_ratings"));
    expect(rows[0].status).toBe("done");
  });
});

describe("comparison for a scanned photo", () => {
  const crop = { x: 0, y: 0, width: 0.5, height: 0.5 };
  it("shows only own garments with a picture and returns only certain, existing answers", async () => {
    const [mine, twin, bare, foreign] = [await createTestItem(a, pullover), await createTestItem(a, pullover), await createTestItem(a, pullover), await createTestItem(b, pullover)];
    await addPicture(mine);
    await addPicture(twin);
    vi.mocked(compareGarments).mockResolvedValue([{ row: 1, same: 2, certain: true }, { row: 2, same: null, certain: true }, { row: 3, same: 1, certain: false }, { row: 9, same: 1, certain: true }]);
    const ask = (index: number, ...candidateIds: string[]) => ({ index, crop, candidateIds });
    const answers = await comparePictures(a, photo, [ask(0, foreign, bare), ask(4, foreign, mine, twin), ask(5, mine), ask(6, twin)]);
    expect(vi.mocked(compareGarments).mock.lastCall![1].candidates).toEqual([2, 1, 1]);
    expect(answers).toEqual([{ index: 4, itemId: twin }, { index: 5, itemId: null }]);
  });
  it("asks nobody when no candidate is left", async () => {
    const foreign = await createTestItem(b, pullover);
    expect(await comparePictures(a, photo, [{ index: 0, crop, candidateIds: [foreign] }])).toBeNull();
    expect(compareGarments).not.toHaveBeenCalled();
  });
  it("refuses questions that are no JSON or point outside the photo", () => {
    const ok = (value: string) => questionsSchema.safeParse(value).success;
    const question = { index: 0, crop, candidateIds: [randomUUID()] };
    expect(ok(JSON.stringify([question]))).toBe(true);
    expect(ok("{")).toBe(false);
    expect(ok(JSON.stringify([{ ...question, crop: { ...crop, x: 5 } }]))).toBe(false);
    expect(ok(JSON.stringify([{ ...question, candidateIds: ["../x"] }]))).toBe(false);
  });
});

it("adds up tokens per person", async () => {
  await Promise.all([recordTokens(a, 100, 20), recordTokens(a, 50, 5)]);
  expect(await as(a, tokensUsed)).toEqual({ input: 150, output: 25, searches: 0 });
  expect(await as(b, tokensUsed)).toEqual({ input: 0, output: 0, searches: 0 });
});
