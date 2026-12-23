import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { translatorFor } from "@/i18n/translator";
import { chatAnswerSchema } from "@/lib/ai/schemas";
import { answerChat } from "@/lib/ai/tasks";
import { chatMessages, items, learnedPreferences, memories, profiles } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { chatView, ChatProblem, converse, declineBrand, rateAnswer, setBrand, type Question } from "@/lib/server/chat";
import { giveFeedback, rateItem } from "@/lib/server/day-commands";
import { deleteItem } from "@/lib/server/items";
import { createTestItem, createTestUser } from "../support/users";

vi.mock("@/lib/ai/tasks", () => ({ answerChat: vi.fn() }));

const t = translatorFor("en");
let a: string, b: string, top: string, top2: string, pants: string, shoes: string;
beforeEach(async () => {
  [a, b] = [await createTestUser(), await createTestUser()];
  top = await createTestItem(a, { category: "top", layer: "base" });
  top2 = await createTestItem(a, { category: "top", layer: "base" });
  pants = await createTestItem(a, { category: "pants", layer: null });
  shoes = await createTestItem(a, { category: "shoes", layer: null });
  vi.mocked(answerChat).mockReset().mockResolvedValue(reply());
});
const reply = (change: object = {}) => chatAnswerSchema.parse({ reply: "So geht es.", looks: [], keep: [], release: [], remember: null, brand: null, ...change });
const as = <T>(user: string, work: (tx: Tx) => Promise<T>) => runAsUser(user, work);
const ask = (change: Partial<Question> = {}, user = a) => converse(user, { requestKey: randomUUID(), text: "Was passt?", current: [], keep: [], swapId: null, ratingId: null, ...change });
const look = (...itemIds: string[]) => ({ itemIds, title: "Look", reason: "Darum." });
const context = () => vi.mocked(answerChat).mock.lastCall![1];

describe("conversation", () => {
  it("shows looks from the own closet only and never offers foreign garments", async () => {
    const foreign = await createTestItem(b, { category: "shoes", layer: null });
    vi.mocked(answerChat).mockResolvedValue(reply({ looks: [look(top, pants, foreign), look(top, pants, shoes)] }));
    const view = await ask({ current: [foreign], keep: [foreign] });
    expect(view.messages.at(-1)).toMatchObject({ dropped: true, looks: [{ itemIds: [top, pants, shoes] }] });
    expect(view.state.current.map((p) => p.id)).toEqual([top, pants, shoes]);
    expect(context()).toMatchObject({ current: [], keep: [] });
    expect(context().options.map((g) => g.id)).not.toContain(foreign);
    expect((await as(b, (tx) => chatView(tx, t))).messages).toEqual([]);
  });
  it("answers a repeated request from memory", async () => {
    const requestKey = randomUUID();
    await ask({ requestKey });
    expect((await ask({ requestKey })).messages).toHaveLength(2);
    expect(answerChat).toHaveBeenCalledTimes(1);
  });
  it("leaves no lone question behind when the provider fails", async () => {
    vi.mocked(answerChat).mockRejectedValue(new Error("down"));
    await expect(ask()).rejects.toThrow("down");
    expect(await as(a, (tx) => tx.$count(chatMessages))).toBe(0);
  });
  it("asks the person, not the provider, when a fixed garment cannot be worn", async () => {
    await as(a, (tx) => tx.update(items).set({ availability: "laundry" }).where(eq(items.id, pants)));
    await expect(ask({ current: [top, pants, shoes], keep: [pants] })).rejects.toThrow(ChatProblem);
    expect(answerChat).not.toHaveBeenCalled();
    expect(await as(a, (tx) => tx.$count(chatMessages))).toBe(0);
  });
  it("swaps one garment and drops an answer that a change in between made wrong", async () => {
    vi.mocked(answerChat).mockResolvedValue(reply({ looks: [look(top2, pants, shoes)] }));
    expect((await ask({ current: [top, pants, shoes], swapId: top })).state.current.map((p) => p.id)).toEqual([top2, pants, shoes]);
    vi.mocked(answerChat).mockImplementation(async () => {
      await as(a, (tx) => tx.update(items).set({ availability: "lent" }).where(eq(items.id, top)));
      return reply({ looks: [look(top, pants, shoes)] });
    });
    expect((await ask({ current: [top2, pants, shoes], swapId: top2 })).messages.at(-1)).toMatchObject({ dropped: true, looks: [] });
  });
  it("sends the earlier conversation along", async () => {
    await ask({ text: "Etwas Helles?" });
    await ask({ text: "Und mutiger?" });
    expect(context().history.map((h) => h.text)).toEqual(["Etwas Helles?", "So geht es."]);
  });
});

describe("what Noise AI learns", () => {
  it("uses a remembered sentence only after a yes and offers it once", async () => {
    vi.mocked(answerChat).mockResolvedValue(reply({ remember: "Trägt nie Shorts." }));
    const { memoryId } = (await ask()).messages.at(-1)!.remember!;
    await ask();
    expect(context().remember).toEqual([]);
    await as(a, (tx) => tx.update(memories).set({ confirmed: true }).where(eq(memories.id, memoryId)));
    await ask();
    expect(context().remember).toEqual(["Trägt nie Shorts."]);
    await as(a, (tx) => tx.delete(memories));
    expect((await ask()).messages.at(-1)!.remember).toBeNull();
    expect(await as(a, (tx) => tx.$count(memories))).toBe(0);
  });
  it("offers nothing while learning is off", async () => {
    await as(a, (tx) => tx.update(profiles).set({ learningEnabled: false }).where(eq(profiles.userId, a)));
    vi.mocked(answerChat).mockResolvedValue(reply({ remember: "Trägt nie Shorts." }));
    expect((await ask()).messages.at(-1)!.remember).toBeNull();
    expect(await as(a, (tx) => rateItem(tx, a, top, 1))).toMatchObject({ ok: false });
  });
  it("enters a brand only for own garments", async () => {
    vi.mocked(answerChat).mockResolvedValue(reply({ brand: { itemId: shoes, brand: "Laufgut" } }));
    expect((await ask()).messages.at(-1)!.brand).toMatchObject({ itemId: shoes, brand: "Laufgut" });
    expect(await as(b, (tx) => setBrand(tx, shoes, "Fremd"))).toBe(false);
    expect(await as(a, (tx) => setBrand(tx, shoes, "Laufgut"))).toBe(true);
    expect((await as(a, (tx) => chatView(tx, t))).messages.at(-1)!.brand).toBeNull();
  });
  it("does not ask about a brand again after a no", async () => {
    vi.mocked(answerChat).mockResolvedValue(reply({ brand: { itemId: shoes, brand: "Laufgut" } }));
    const { id } = (await ask()).messages.at(-1)!;
    const brand = async () => (await as(a, (tx) => chatView(tx, t))).messages.at(-1)!.brand;
    await as(b, (tx) => declineBrand(tx, id));
    expect(await brand()).not.toBeNull();
    await as(a, (tx) => declineBrand(tx, id));
    expect(await brand()).toBeNull();
  });
  it("reads opinions about answers and looks in the next question", async () => {
    const id = (await ask()).messages.at(-1)!.id;
    const say = (user: string) => as(user, (tx) => rateAnswer(tx, { about: "message", id, verdict: -1, reasons: ["too_vague", "precise"], note: "mehr Mut" }));
    expect(await say(b)).toBe(false);
    expect(await say(a)).toBe(true);
    await as(a, (tx) => giveFeedback(tx, a, { itemIds: [top, pants, shoes], verdict: -1, reasons: [], note: "Ärmel zu lang" }));
    await ask();
    expect(context().feedback.join("\n")).toMatch(/not helpful \(Too general, mehr Mut\)/);
    expect(context().feedback.join("\n")).toContain("Ärmel zu lang");
  });
  it("replaces an opinion about a garment and forgets it with the garment", async () => {
    await as(a, (tx) => rateItem(tx, a, top, 1));
    await as(a, (tx) => rateItem(tx, a, top, -1));
    expect(await as(a, (tx) => tx.select().from(learnedPreferences))).toMatchObject([{ key: `item:${top}`, weight: -0.5 }]);
    await as(a, (tx) => deleteItem(tx, top));
    expect(await as(a, (tx) => tx.$count(learnedPreferences))).toBe(0);
  });
});
