import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAiClient, getUserAiClient } from "@/lib/ai/client";
import { PER_SHEET, pieceSheet } from "@/lib/ai/image";
import { looksPrompt, weekPrompt, type LooksBrief, type WeekBrief } from "@/lib/ai/prompts";
import { suggestLooks, suggestWeek } from "@/lib/ai/tasks";
import { seasonOf } from "@/lib/domain/day";
import { checkLook } from "@/lib/domain/rules";
import { forAi } from "@/lib/domain/style-profile";
import { translatorFor } from "@/i18n/translator";
import { startMockProvider } from "@/tests/support/mock-provider";
import { garment } from "@/tests/support/wardrobe";
import { openPolicy } from "./open-policy";

const language = { language: "de", locale: "de-DE", responseLanguage: "German", measurementSystem: "metric", currency: "EUR" } as const;
vi.mock("@/lib/ai/client", async (original) => ({ ...(await original<object>()), getUserAiClient: vi.fn() }));
vi.mock("@/lib/ai/limits", () => ({ consumeAiLimit: vi.fn(), recordTokens: vi.fn() }));
vi.mock("@/lib/ai/language", () => ({ languageOf: async () => language }));

const mock = await startMockProvider({ trickleMs: 100 });
const garments = [...Array(6)].flatMap((_, i) => [garment(`t${i}`, "top"), garment(`p${i}`, "pants"), garment(`s${i}`, "shoes")]);
const brief: LooksBrief = {
  occasion: "Casual", weather: null, season: "winter", wardrobe: {}, learned: [], worn: [], feedback: [], earlier: [], profile: {}, remember: [], options: garments, commute: "walk", pinned: [], neverTogether: [], shown: [],
};
const check = (look: Parameters<typeof checkLook>[0]) => checkLook(look, { garments: new Map(garments.map((g) => [g.id, g])), restrictions: { neverTerms: [], excludedToday: new Set(), pairs: [] } });
const suggest = (more: Partial<Parameters<typeof suggestLooks>[1]> = {}) => suggestLooks("u", { brief, check, known: new Set(), ...more });
const look = (n: number, score: number, itemIds = [`t${n}`, `p${n}`, `s${n}`]) => ({ idea: "Plan", itemIds, weakness: "Zweifel", score, title: `Look ${n}`, reason: "Darum." });
const titles = async (...args: Parameters<typeof suggest>) => (await suggest(...args)).map((l) => l.title);

beforeEach(() => {
  mock.setMode("ok");
  mock.setAnswer(null);
  vi.mocked(getUserAiClient).mockResolvedValue(createAiClient({ baseUrl: mock.baseUrl, visionModel: "mock-vision", textModel: "mock-text", imageModel: "", apiKey: null }, openPolicy));
});

describe("the choice among the proposals", () => {
  it("shows the first three good ones in the order of the model, then the best of the rest, and no filler", async () => {
    mock.setAnswer(() => ({ looks: [look(0, 7), look(1, 9), look(2, 5), look(3, 8), look(4, 6), look(5, 7)] }));
    expect(await titles()).toEqual(["Look 0", "Look 1", "Look 3", "Look 5"]);
    expect(mock.requests).toHaveLength(1);
  });
  it("shows two good ones rather than a third weak one, and a weak one only when there is nothing else", async () => {
    mock.setAnswer(() => ({ looks: [look(0, 8), look(1, 7), look(2, 4)] }));
    expect(await titles()).toEqual(["Look 0", "Look 1"]);
    mock.setAnswer(() => ({ looks: [look(0, 3), look(1, 5)] }));
    expect(await titles()).toEqual(["Look 1"]);
  });
  it("keeps one of two looks that are nearly the same: the one on the screen, otherwise the better one", async () => {
    mock.setAnswer(() => ({ looks: [look(0, 6), look(1, 9, ["t0", "p0", "s1"]), look(2, 8), look(3, 8)] }));
    expect(await titles()).toEqual(["Look 0", "Look 2", "Look 3"]);
    mock.setAnswer(() => ({ looks: [look(0, 5), look(1, 9, ["t0", "p0", "s1"]), look(2, 8), look(3, 8), look(4, 6), look(5, 7, ["t4", "p4", "s5"])] }));
    expect(await titles()).toEqual(["Look 1", "Look 2", "Look 3", "Look 5"]);
  });
  it("asks once more when rules cost too many looks, says why, and keeps the good ones of the first answer", async () => {
    mock.setAnswer((data) => ({ looks: data.rejected.length ? [look(1, 7), look(2, 9)] : [look(0, 8), look(4, 9, ["t4", "p4"]), look(5, 9, ["t5", "p5", "ghost"])] }));
    expect(await titles()).toEqual(["Look 0", "Look 1", "Look 2"]);
    expect(mock.requests).toHaveLength(2);
    const { rejected, shown } = JSON.parse(mock.requests[1].body.messages[1].content[0]?.text ?? mock.requests[1].body.messages[1].content);
    expect(rejected).toEqual([{ itemIds: ["t4", "p4"], problems: ["missing_slot: shoes"] }, { itemIds: ["t5", "p5", "ghost"], problems: ["unknown_item", "missing_slot: shoes"] }]);
    expect(shown).toEqual([["t0", "p0", "s0"]]);
  });
  it("does not ask again when two good ones are there, but does for one good one and a filler", async () => {
    const broken = look(4, 9, ["t4", "p4"]);
    mock.setAnswer(() => ({ looks: [look(0, 8), look(1, 6), broken] }));
    expect(await titles()).toEqual(["Look 0", "Look 1"]);
    expect(mock.requests).toHaveLength(1);
    mock.setMode("ok");
    mock.setAnswer((data) => ({ looks: data.rejected.length ? [look(2, 7)] : [look(0, 8), look(1, 5), broken] }));
    expect(await titles()).toEqual(["Look 0", "Look 2"]);
    expect(mock.requests).toHaveLength(2);
  });
  it("keeps the first answer when the second question fails", async () => {
    mock.setAnswer((data) => { if (data.rejected.length) return { nonsense: true }; return { looks: [look(0, 8), look(4, 9, ["t4", "p4"])] }; });
    expect(await titles()).toEqual(["Look 0"]);
  });
  it("does not show a look again", async () => {
    mock.setAnswer((data) => ({ looks: data.rejected.length ? [look(3, 8)] : [look(0, 9)] }));
    expect(await titles({ known: new Set(["p0+s0+t0"]) })).toEqual(["Look 3"]);
  });
});

describe("looks that appear while the model still writes", () => {
  const six = { looks: [look(0, 7), look(1, 9), look(2, 5), look(3, 8), look(4, 6), look(5, 7)] };
  const watched = async () => {
    const seen: { title: string; at: number }[] = [];
    const looks = await suggest({ onLook: ({ title }) => seen.push({ title, at: performance.now() }) });
    return { seen: seen.map((l) => l.title), waited: performance.now() - (seen[0]?.at ?? performance.now()), looks: looks.map((l) => l.title) };
  };
  it("are told one by one, long before the end, and stay in their place", async () => {
    mock.setAnswer(() => six);
    mock.setMode("trickle");
    const { seen, waited, looks } = await watched();
    expect(seen).toEqual(["Look 0", "Look 1", "Look 3"]);
    expect(looks).toEqual(["Look 0", "Look 1", "Look 3", "Look 5"]);
    // Four pauses of the provider follow the first look.
    expect(waited).toBeGreaterThan(300);
  });
  it("survive a provider that breaks off", async () => {
    mock.setAnswer(() => six);
    mock.setMode("breaks_off");
    expect(await watched()).toMatchObject({ seen: ["Look 0"], looks: ["Look 0"] });
  });
  it.each(["no_stream", "stream_ignored", "no_json_schema"] as const)("come all the same from a provider with %s", async (mode) => {
    mock.setAnswer(() => six);
    mock.setMode(mode);
    expect((await watched()).looks).toEqual(["Look 0", "Look 1", "Look 3", "Look 5"]);
    expect(mock.requests).toHaveLength(mode === "stream_ignored" ? 1 : 2);
  });
  it("are not told twice when the model has to correct its answer", async () => {
    mock.setAnswer(() => six);
    mock.setMode("invalid_once");
    expect((await watched()).seen).toEqual(["Look 0", "Look 1", "Look 3"]);
  });
  it("count their tokens and leave a line about the time that says nothing about the person", async () => {
    const [log, onUsage] = [vi.spyOn(console, "info").mockImplementation(() => {}), vi.fn(async () => {})];
    vi.mocked(getUserAiClient).mockResolvedValue({ ...createAiClient({ baseUrl: mock.baseUrl, visionModel: "mock-vision", textModel: "mock-text", imageModel: "", apiKey: "secret-key" }, openPolicy), onUsage });
    await suggest({ brief: { ...brief, occasion: "Geheimes Treffen" } });
    const [text, facts] = log.mock.lastCall!;
    log.mockRestore();
    expect(onUsage).toHaveBeenCalledExactlyOnceWith(100, 20);
    expect(text).toBe("ai answer");
    expect(facts).toEqual({ model: "mock-text", ms: expect.any(Number), firstTextMs: expect.any(Number), inputTokens: 100, outputTokens: 20 });
  });
});

describe("completing what the person began", () => {
  const completes = { brief: { ...brief, pinned: ["t0", "p0"], completes: true } };
  it("takes looks that differ in one piece, but not the same one twice", async () => {
    mock.setAnswer(() => ({ looks: [look(1, 9, ["t0", "p0", "s1"]), look(2, 8, ["t0", "p0", "s2"]), look(3, 7, ["s1", "p0", "t0"])] }));
    expect(await titles(completes)).toEqual(["Look 1", "Look 2"]);
  });
  it("tells the model what is laid out", () => {
    const { instructions, data } = looksPrompt(completes.brief, [], language);
    expect(instructions).toContain("already laid out");
    expect(JSON.parse(data).pinned).toEqual(["t0", "p0"]);
  });
});

describe("pictures of the pieces", () => {
  const square = (background: string) => sharp({ create: { width: 90, height: 120, channels: 3, background } }).webp().toBuffer();
  it("go to the model for pictures, every sheet of them", async () => {
    const sheet = await pieceSheet([{ data: await square("#aa0000"), crop: null }], 1);
    await suggest({ sheets: [sheet, sheet] });
    const { body } = mock.requests[0];
    expect(body.model).toBe("mock-vision");
    expect(body.messages[1].content.filter((part: { type: string }) => part.type === "image_url")).toHaveLength(2);
    expect(body.messages[0].content).toContain("2 sheets");
  });
  it("stay away without sheets, and when the provider refuses them the descriptions are enough", async () => {
    await suggest();
    expect(mock.requests[0]).toMatchObject({ hasImage: false, body: { model: "mock-text" } });
    mock.setMode("images_unsupported");
    expect(await suggest({ sheets: [await square("#00aa00")] })).not.toHaveLength(0);
    expect(mock.requests.map((r) => r.hasImage)).toEqual([true, false]);
    expect(mock.requests[1].body.messages[0].content).toContain("You see no pictures");
  });
  it("lie in rows on the sheet, each below its number", async () => {
    const data = await square("#c02020");
    const sheet = await sharp(await pieceSheet(Array(7).fill({ data, crop: null }), 98)).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => [...sheet.data.subarray((y * sheet.info.width + x) * 3, (y * sheet.info.width + x) * 3 + 3)];
    const red = ([r, g]: number[]) => r > 150 && g < 80;
    const cell = (i: number) => ({ x: 12 + (i % 5) * 252, y: 12 + Math.floor(i / 5) * 288 });
    for (let i = 0; i < 7; i++) expect(red(at(cell(i).x + 120, cell(i).y + 36 + 120)), `piece ${i}`).toBe(true);
    expect(red(at(cell(7).x + 120, cell(7).y + 156))).toBe(false);
    // The digits are white on black: 98 has two of them, 100 has three.
    const white = (i: number) => Array.from({ length: 80 }, (_, x) => at(cell(i).x + x, cell(i).y + 6)).filter(([r]) => r > 200).length;
    expect(white(0)).toBeGreaterThan(20);
    expect(white(2)).toBeGreaterThan(white(0));
    expect(PER_SHEET).toBe(20);
  });
});

describe("what the model gets to know", () => {
  const sent = (more: Partial<LooksBrief>) => JSON.parse(looksPrompt({ ...brief, ...more }, [], language).data);
  it("tells similar pieces apart, with the opinion of the person and the number of the picture", () => {
    const tee = { ...garment("tee", "top", { seasons: ["summer"] }), detail: "large skull on the back", lettering: "PALEFACE", opinion: "likes" as const, picture: 7, notes: "private" };
    const { pieces, season, earlierAdvice } = sent({ options: [tee], earlier: ["Wear the chain on top."] });
    expect(pieces[0]).toMatchObject({ detail: "large skull on the back", lettering: "PALEFACE", seasons: ["summer"], opinion: "likes", picture: 7 });
    expect(JSON.stringify(pieces)).not.toContain("private");
    expect([season, earlierAdvice]).toEqual(["winter", ["Wear the chain on top."]]);
  });
  it("starts from the piece of the day only when there is one", () => {
    expect(looksPrompt({ ...brief, pinned: ["t1"] }, [], language).instructions).toContain("leads it");
    expect(looksPrompt(brief, [], language).instructions).not.toContain("leads it");
  });
  it("hears everything a person avoids, also after a long list of what they like", () => {
    const styles = Object.fromEntries([...Array.from({ length: 40 }, (_, i) => [`A very own style number ${i}`, "often"]), ["Business", "avoid"]]);
    const facts = forAi(translatorFor("en"), { styles });
    expect(JSON.stringify(facts)).toContain("Business");
  });
  it("knows the season on both halves of the earth", () => {
    expect([seasonOf("2026-12-27", 52), seasonOf("2026-12-27", -33), seasonOf("2026-03-01", null), seasonOf("2026-11-30", null)]).toEqual(["winter", "summer", "spring", "autumn"]);
  });
});

describe("the looks of a week", () => {
  const day = (n: number) => ({ day: n, occasion: "Casual", weather: null, pinned: [], notOnThisDay: [], before: [] });
  const week: WeekBrief = { ...brief, days: [1, 2, 4].map(day), fixed: [{ day: 3, itemIds: ["t3", "p3", "s3"] }] };
  /** Rules of the day, and no top twice. */
  const judge = (_day: number, l: Parameters<typeof check>[0], certain: ReadonlyMap<number, Parameters<typeof check>[0]>) => {
    const violations = check(l);
    return violations.length ? violations : [...certain.values()].some((other) => other[0].itemId === l[0].itemId) ? "top_twice" : [];
  };
  const forDay = (n: number, ...itemIds: string[]) => ({ ...look(n, 8, itemIds), day: n });
  const plan = (more: Partial<Parameters<typeof suggestWeek>[1]> = {}) => suggestWeek("u", { brief: week, check: judge, ...more });
  const said = (i: number) => { const { content } = mock.requests[i].body.messages[1]; return JSON.parse(typeof content === "string" ? content : content[0].text); };

  it("come in one answer, one per day, whatever else the model writes", async () => {
    mock.setAnswer(() => ({ looks: [forDay(4, "t4", "p4", "s4"), forDay(1, "t0", "p0", "s0"), forDay(1, "t5", "p5", "s5"), forDay(3, "t5", "p5", "s5"), forDay(2, "t2", "p2", "s2"), forDay(9, "t1", "p1", "s1")] }));
    const told: number[] = [];
    const looks = await plan({ onLook: (l) => told.push(l.day) });
    expect(looks.map((l) => [l.day, l.look[0].itemId])).toEqual([[1, "t0"], [2, "t2"], [4, "t4"]]);
    expect(told).toEqual([4, 1, 2]);
    expect(mock.requests).toHaveLength(1);
    expect(said(0)).toMatchObject({ task: "week", days: [{ day: 1 }, { day: 2 }, { day: 4 }], fixed: [{ day: 3, itemIds: ["t3", "p3", "s3"] }] });
  });
  it("are asked for once more only for the days that failed, with the reasons and the days that are certain", async () => {
    mock.setAnswer((data) => ({ looks: data.rejected.length ? [forDay(2, "t2", "p2", "s2"), forDay(4, "t0", "p4", "s4")] : [forDay(1, "t0", "p0", "s0"), forDay(2, "t0", "p2", "s2"), forDay(4, "t4", "ghost")] }));
    expect((await plan()).map((l) => l.day)).toEqual([1, 2]);
    expect(mock.requests).toHaveLength(2);
    expect(said(1).days.map((d: { day: number }) => d.day)).toEqual([2, 4]);
    expect(said(1).fixed.map((d: { day: number }) => d.day)).toEqual([3, 1]);
    expect(said(1).rejected).toEqual([{ day: 2, itemIds: ["t0", "p2", "s2"], problems: ["top_twice"] }, { day: 4, itemIds: ["t4", "ghost"], problems: ["unknown_item"] }]);
  });
  it("that arrived stay when the second question fails, and without any it is an error", async () => {
    mock.setAnswer((data) => (data.rejected.length ? { nonsense: true } : { looks: [forDay(1, "t0", "p0", "s0"), forDay(2, "t0", "p2", "s2")] }));
    expect((await plan()).map((l) => l.day)).toEqual([1]);
    mock.setAnswer(() => ({ looks: [forDay(1, "ghost")] }));
    await expect(plan()).rejects.toMatchObject({ code: "invalid_output" });
  });
  it("come from the descriptions when the provider refuses pictures", async () => {
    mock.setMode("images_unsupported");
    mock.setAnswer(() => ({ looks: [forDay(1, "t0", "p0", "s0"), forDay(2, "t1", "p1", "s1"), forDay(4, "t2", "p2", "s2")] }));
    const sheet = await sharp({ create: { width: 20, height: 20, channels: 3, background: "red" } }).jpeg().toBuffer();
    expect(await plan({ sheets: [sheet] })).toHaveLength(3);
    expect(mock.requests.map((r) => r.hasImage)).toEqual([true, false]);
  });
  it("are asked for without a date and without anything the model does not need", () => {
    const { data, instructions } = weekPrompt(week, [], language, 2);
    expect(data).not.toMatch(/\d{4}-\d\d-\d\d/);
    expect(instructions).toContain("2 sheets");
    expect(instructions).not.toMatch(/undefined|\[object/);
  });
});
