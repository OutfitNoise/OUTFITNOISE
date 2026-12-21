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
import { createRating } from "@/lib/server/ratings";
import { saveAnswers } from "@/lib/server/style";
import { compareOpen, decide, type Decision } from "@/lib/server/wardrobe-check";
import { MOCK_SCAN } from "../support/mock-provider";
import { createTestItem, createTestUser } from "../support/users";

vi.mock("@/lib/ai/tasks", () => ({ rateOutfit: vi.fn(), compareGarments: vi.fn() }));
vi.mock("@/lib/ai/client", () => ({ getUserAiClient: async () => ({ baseUrl: "https://ai.example/v1", model: () => ({}) }) }));

const criterion = { score: 7, note: "gut" };
const answer = (change: object = {}) => ratingAnswerSchema.parse({
  overall: 7, summary: "Ruhig.", criteria: Object.fromEntries(CRITERIA.map(([id]) => [id, criterion])), strengths: [], changes: [], alternative: null, shopping: "Ein Gürtel.",
  garments: MOCK_SCAN.garments, ...change,
});
const swap = (inItemId: string, outGarment: number | null = null) => ({ text: `Tausch ${inItemId}`, kind: "swap", outGarment, inItemId });
const pullover = { layer: "mid", subcategory: "Strickpullover", colorName: "offwhite", colorHex: "#eee8da", pattern: "uni", length: "regular" } as const;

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
    expect(JSON.stringify(context)).not.toContain("181");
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

it("adds up tokens per person", async () => {
  await Promise.all([recordTokens(a, 100, 20), recordTokens(a, 50, 5)]);
  expect(await as(a, tokensUsed)).toEqual({ input: 150, output: 25 });
  expect(await as(b, tokensUsed)).toEqual({ input: 0, output: 0 });
});
