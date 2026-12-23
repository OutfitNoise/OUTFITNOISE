import { describe, expect, it } from "vitest";
import { translatorFor } from "@/i18n/translator";
import { createScorer, scoreGarment } from "@/lib/domain/score";
import { answersPatch } from "@/lib/domain/style-answers";
import { forAi, likesAndDislikes, styleDna, toAnswers, toColumns, type Answers } from "@/lib/domain/style-profile";
import { PairBook } from "@/lib/domain/rules";
import { planDay } from "@/lib/domain/day";
import type { Garment } from "@/lib/domain/types";
import { garment } from "../support/wardrobe";

const t = translatorFor("de");
const columns = { displayName: "Person", styleText: "", styleTags: [], favoriteColors: [], contrast: 0, commute: "walk" as const, shareBodyData: false };
const body: Answers = { height: 181, weight: 80, gender: "other", sizes: [{ kind: "shoes", size: "43", brand: "" }], special: "Wollallergie" };

describe("what the AI provider gets", () => {
  it("holds back everything about the body until the person allows it", () => {
    const answers = toAnswers({ ...columns, style: { ...body, fits: { Oversized: "like" } } });
    const held = JSON.stringify(forAi(t, answers));
    expect(held).toContain("Oversized");
    expect(held).not.toMatch(/181|80|Anders|43|Wollallergie|Person/);
    const shared = JSON.stringify(forAi(t, { ...answers, shareBodyData: true }));
    expect(shared).toContain("181 cm");
    expect(shared).toContain("Schuhe 43");
    expect(shared).not.toContain("Person");
  });
  it("keeps the budget back while shopping ideas are off", () => {
    expect(JSON.stringify(forAi(t, { budget: 120 }))).not.toContain("120");
    expect(JSON.stringify(forAi(t, { budget: 120, shopping: true }))).toMatch(/120\s€/);
  });
});

describe("answers", () => {
  it("refuse invented options, a second main style and numbers out of range", () => {
    const ok = (patch: unknown) => answersPatch.safeParse(patch).success;
    expect(ok({ styles: { Punk: "main", Eigenes: "often" }, height: null })).toBe(true);
    expect(ok({ styles: { Punk: "main", Rock: "main" } })).toBe(false);
    expect(ok({ styles: { Punk: "whatever" } })).toBe(false);
    expect(ok({ patterns: { "<b>": "like" } })).toBe(false);
    expect(ok({ height: 999 })).toBe(false);
    expect(answersPatch.parse({ userId: "x" })).toEqual({});
  });
  it("store the same id for a word of any language and keep own words", () => {
    expect(answersPatch.parse({ colors: { Schwarz: "like", "light blue": "avoid", Mint: "some" } })).toEqual({ colors: { black: "like", light_blue: "avoid", Mint: "some" } });
  });
  it("survive the way into the columns and back, also settings from before the profile existed", () => {
    const { columns: changed, style } = toColumns({ styles: { Punk: "main", Business: "avoid" }, colors: { black: "like", yellow: "avoid" }, contrast: "2" });
    expect(changed).toEqual({ styleTags: ["punk"], favoriteColors: ["black"], contrast: 2 });
    const back = toAnswers({ ...columns, ...changed, style: style as Answers });
    expect(back.styles).toEqual({ Punk: "main", Business: "avoid" });
    expect(back.colors).toEqual({ black: "like", yellow: "avoid" });
    const old = toAnswers({ ...columns, styleTags: ["schlicht"], favoriteColors: ["Mint"], style: {} });
    expect(answersPatch.safeParse(old).success).toBe(true);
    expect(old.colors).toEqual({ mint: "like" });
  });
});

it("the summary says nothing the person did not say", () => {
  expect(styleDna(t, toAnswers({ ...columns, style: {} }))).toEqual({ rows: [], summary: "" });
  const { rows, summary } = styleDna(t, { styles: { Punk: "main" }, colors: { yellow: "avoid" } });
  expect(rows).toEqual([{ step: "stil", label: "Hauptstil", value: "Punk" }]);
  expect(summary).toBe("Deine Basis ist Punk. Nicht deins: gelb.");
});

it("avoided kinds lose, also as part of a longer word, and the style Rock does not mean the skirt", () => {
  const score = (g: Partial<Garment>, style: Answers) => scoreGarment(createScorer({
    needs: planDay({ occasion: "casual", eveningOccasion: null, commute: "walk", weather: null, warmthOffset: 0 }), pairs: new PairBook([]),
    taste: { contrast: 0, favoriteColors: [], styleTags: [], learned: new Map(), marks: likesAndDislikes(style) },
    history: { today: "2026-01-01", wornCombos: new Map(), verdicts: new Map() },
  }), garment("x", "top", g), "top");
  expect(score({ subcategory: "Regenjacke" }, { garments: { jackets: "avoid" } })).toBeLessThan(score({ subcategory: "Regenjacke" }, {}));
  expect(score({ material: "cotton" }, { materials: { wool: "avoid" } })).toBe(score({ material: "cotton" }, {}));
  expect(score({ subcategory: "Rock" }, { styles: { Rock: "avoid" } })).toBe(score({ subcategory: "Rock" }, {}));
  expect(score({ pattern: "striped" }, { patterns: { striped: "like" } })).toBeGreaterThan(score({ pattern: "striped" }, {}));
});
