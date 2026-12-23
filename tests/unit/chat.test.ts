import { describe, expect, it } from "vitest";
import { translatorFor } from "@/i18n/translator";
import { chatAnswerSchema } from "@/lib/ai/schemas";
import { checkedAnswer, mentioned } from "@/lib/domain/chat";
import { describeLearned, trusted } from "@/lib/domain/learned";

const t = translatorFor("de");
const answer = (change: object = {}) => chatAnswerSchema.parse({ reply: "So.", looks: [], keep: [], release: [], remember: null, brand: null, ...change });
const look = (...itemIds: string[]) => ({ itemIds, title: "Look", reason: "Darum." });
const rules = (change: object = {}) => ({
  offered: new Set(["shirt", "shirt2", "pants", "pants2", "shoes", "shoes2"]), wearable: (ids: string[]) => ids.length === 3,
  state: { current: ["shirt", "pants", "shoes"], keep: [] as string[], ratingId: null }, swapId: null, ...change,
});

describe("checkedAnswer", () => {
  it("never lets go of what the person fixed", () => {
    const state = { current: ["shirt", "pants", "shoes"], keep: ["pants"], ratingId: null };
    const result = checkedAnswer(answer({ looks: [look("shirt2", "pants2", "shoes"), look("shirt2", "pants", "shoes2")] }), rules({ state }));
    expect(result.looks.map((l) => l.itemIds)).toEqual([["shirt2", "pants", "shoes2"]]);
    expect(result).toMatchObject({ dropped: true, state: { current: ["shirt2", "pants", "shoes2"], keep: ["pants"] } });
  });
  it("releases on request and remembers what was fixed in words", () => {
    const state = { current: ["shirt", "pants", "shoes"], keep: ["pants"], ratingId: null };
    const result = checkedAnswer(answer({ keep: ["shoes", "shirt2"], release: ["pants"], looks: [look("shirt2", "pants2", "shoes")] }), rules({ state }));
    expect(result.state).toMatchObject({ current: ["shirt2", "pants2", "shoes"], keep: ["shoes"] });
  });
  it("changes only the garment that is being swapped", () => {
    const swapped = (...ids: string[]) => checkedAnswer(answer({ looks: [look(...ids)] }), rules({ swapId: "shoes" })).looks.length;
    expect(swapped("shirt", "pants", "shoes2")).toBe(1);
    expect(swapped("shirt2", "pants", "shoes2")).toBe(0);
    expect(swapped("shirt2", "pants", "shoes")).toBe(0);
  });
  it("drops invented, incomplete, repeated and unchanged looks and keeps the old one on the table", () => {
    const result = checkedAnswer(answer({ looks: [look("shirt", "pants", "ghost"), look("shirt", "pants"), look("shoes", "pants", "shirt")] }), rules());
    expect(result).toMatchObject({ looks: [], dropped: true, state: { current: ["shirt", "pants", "shoes"] } });
    expect(checkedAnswer(answer({ looks: [look("shirt2", "pants", "shoes"), look("shoes", "shirt2", "pants")] }), rules()).looks).toHaveLength(1);
  });
});

it("finds the garments a sentence talks about", () => {
  const garments = ["schwarze Cargohose", "weiße Sneaker", "blaues Hemd"];
  expect(mentioned("Kombiniere meine schwarze Cargo", garments, (g) => g)).toEqual(["schwarze Cargohose"]);
  expect(mentioned("Mit den weißen Sneakern?", garments, (g) => g)).toEqual(["weiße Sneaker"]);
  expect(mentioned("Was geht heute?", garments, (g) => g)).toEqual([]);
});

it("counts a single remark half, lets it fade, and keeps what the person confirmed", () => {
  const now = Date.now();
  const row = { weight: 0.4, evidence: 1, confirmed: false, updatedAt: new Date(now) };
  const old = new Date(now - 182 * 86_400_000);
  expect(trusted(row, now)).toBeCloseTo(0.2);
  expect(trusted({ ...row, evidence: 3 }, now)).toBeCloseTo(0.4);
  expect(trusted({ ...row, evidence: 3, updatedAt: old }, now)).toBeCloseTo(0.2);
  expect(trusted({ ...row, confirmed: true, updatedAt: old }, now)).toBe(0.4);
});
it("names learned garments and hides those that are gone", () => {
  expect(describeLearned(t, { key: "item:1", weight: -1 }, () => "Rote Schuhe")).toContain("Rote Schuhe");
  expect(describeLearned(t, { key: "item:1", weight: -1 }, () => undefined)).toBeNull();
});
