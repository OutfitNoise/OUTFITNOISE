import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAiClient, getUserAiClient } from "@/lib/ai/client";
import { recreateLook, type RecreatedLook } from "@/lib/ai/tasks";
import { itemFacts } from "@/lib/domain/recognize";
import { checkLook } from "@/lib/domain/rules";
import { startMockProvider } from "@/tests/support/mock-provider";
import { garment } from "@/tests/support/wardrobe";
import { openPolicy } from "./open-policy";

const language = { language: "de", locale: "de-DE", responseLanguage: "German", measurementSystem: "metric", currency: "EUR" } as const;
vi.mock("@/lib/ai/client", async (original) => ({ ...(await original<object>()), getUserAiClient: vi.fn() }));
vi.mock("@/lib/ai/limits", () => ({ consumeAiLimit: vi.fn(), recordTokens: vi.fn() }));
vi.mock("@/lib/ai/language", () => ({ languageOf: async () => language }));

const mock = await startMockProvider({ trickleMs: 150 });
const picture = await sharp({ create: { width: 40, height: 60, channels: 3, background: "#888" } }).jpeg().toBuffer();
const closet = [...Array(4)].flatMap((_, i) => [garment(`t${i}`, "top"), garment(`p${i}`, "pants"), garment(`s${i}`, "shoes")]);
const recreate = (more: Partial<Parameters<typeof recreateLook>[1]> = {}, garments = closet) => recreateLook("u", {
  photo: picture, sheets: [], facts: new Map(garments.map((g) => [g.id, itemFacts({ ...g, secondaryColors: [], printColors: [], brand: null, lettering: null })])),
  brief: { profile: {}, remember: [], learned: [], neverTogether: [], options: garments },
  check: (look, strict) => checkLook(look, { garments: new Map(garments.map((g) => [g.id, g])), restrictions: { neverTerms: [], excludedToday: new Set(), pairs: [] } })
    .filter((v) => v.kind !== "missing_slot" || (strict && garments.some((g) => g.category === { bottom: "pants", top: "top", shoes: "shoes" }[v.slot as "top"]))),
  ...more,
});
const seen = (name: string, category: string) => ({ name, category, layer: null, subcategory: null, color: null, pattern: null });
const garments = [seen("Shirt", "top"), seen("Hose", "pants"), seen("Schuhe", "shoes")];
const look = (title: string, ids: string[]) => ({ idea: "", parts: ids.map((itemId, i) => ({ garment: i + 1, itemId, match: "similar", note: "" })), weakness: "", title, reason: "Darum." });
const titles = (looks: RecreatedLook[]) => looks.map((l) => l.title);
const images = (at: number) => mock.requests[at].body.messages.at(1).content.filter((p: { type: string }) => p.type === "image_url").length;

beforeEach(() => {
  mock.setMode("ok");
  mock.setAnswer(null);
  vi.mocked(getUserAiClient).mockResolvedValue(createAiClient({ baseUrl: mock.baseUrl, visionModel: "mock-vision", textModel: "mock-text", imageModel: "", apiKey: null }, openPolicy));
});

describe("a look rebuilt from a picture", () => {
  it("tells every look as soon as it is written, with the garments of the picture, and at most three", async () => {
    mock.setMode("trickle");
    mock.setAnswer(() => ({ garments, looks: [look("A", ["t0", "p0", "s0"]), look("B", ["t1", "p1", "s1"]), look("C", ["t2", "p2", "s2"]), look("D", ["t3", "p3", "s3"])] }));
    const told: [string, number, (string | null)[]][] = [];
    const started = performance.now();
    const { garments: found, looks } = await recreate({ onLook: (l) => told.push([l.title, performance.now() - started, l.lines.map((line) => line.name)]) });
    expect(told.map(([title, , names]) => [title, names])).toEqual(["A", "B", "C"].map((title) => [title, ["Shirt", "Hose", "Schuhe"]]));
    expect(told[2][1] - told[0][1]).toBeGreaterThan(200);
    expect(titles(looks)).toEqual(["A", "B", "C"]);
    expect(found).toHaveLength(3);
    expect(mock.requests).toHaveLength(1);
  });
  it("gives the same result when the provider does not stream, or writes the looks before the garments", async () => {
    mock.setMode("no_stream");
    mock.setAnswer(() => ({ garments, looks: [look("A", ["t0", "p0", "s0"])] }));
    expect(titles((await recreate()).looks)).toEqual(["A"]);
    mock.setMode("ok");
    mock.setAnswer(() => ({ looks: [look("A", ["t0", "p0", "s0"])], garments }));
    const { looks } = await recreate();
    expect(looks.map((l) => l.lines.map((line) => line.verdict))).toEqual([["similar", "similar", "similar"]]);
  });
  it("drops invented pieces and asks once more with the reason", async () => {
    mock.setAnswer((data) => ({ garments, looks: [data.rejected.length ? look("Besser", ["t1", "p1", "s1"]) : look("Erfunden", ["t0", "ghost", "s0"])] }));
    expect(titles((await recreate()).looks)).toEqual(["Besser"]);
    expect(mock.requests).toHaveLength(2);
    expect(JSON.parse(mock.requests[1].body.messages[1].content[0].text).rejected).toEqual([{ itemIds: ["t0", "ghost", "s0"], problems: ["missing_slot: bottom", "unknown_item"] }]);
  });
  it("does not ask again when one look is good", async () => {
    mock.setAnswer(() => ({ garments, looks: [look("Ohne Schuhe", ["t0", "p0"]), look("Gut", ["t1", "p1", "s1"])] }));
    expect(titles((await recreate()).looks)).toEqual(["Gut"]);
    expect(mock.requests).toHaveLength(1);
  });
  it("shows an unfinished look at once when the closet has nothing for the gap", async () => {
    mock.setAnswer(() => ({ garments, looks: [look("Ohne Schuhe", ["t0", "p0"])] }));
    const { looks } = await recreate({}, closet.filter((g) => g.category !== "shoes"));
    expect(looks[0].lines.map((l) => l.verdict)).toEqual(["similar", "similar", "missing"]);
    expect(mock.requests).toHaveLength(1);
  });
  it("shows an unfinished look rather than none when the model leaves the gap twice", async () => {
    mock.setAnswer(() => ({ garments, looks: [look("Ohne Schuhe", ["t0", "p0"])] }));
    expect(titles((await recreate()).looks)).toEqual(["Ohne Schuhe"]);
    expect(mock.requests).toHaveLength(2);
  });
  it("refuses a look that has nothing to do with the picture", async () => {
    const free = { ...look("Frei", ["t0", "p0", "s0"]), parts: ["t0", "p0", "s0"].map((itemId) => ({ garment: null, itemId, match: "close", note: "" })) };
    mock.setAnswer(() => ({ garments, looks: [free] }));
    expect(await recreate()).toMatchObject({ garments: [{}, {}, {}], looks: [] });
  });
  it("says that a picture shows no clothes, without a second question", async () => {
    mock.setAnswer(() => ({ garments: [], looks: [] }));
    expect(await recreate()).toEqual({ garments: [], looks: [] });
    expect(mock.requests).toHaveLength(1);
  });
  it("sends the look first and then the sheets, and the look alone to a provider that takes only one picture", async () => {
    await recreate({ sheets: [picture, picture] });
    expect(images(0)).toBe(3);
    mock.setMode("images_unsupported");
    await expect(recreate({ sheets: [picture, picture] })).rejects.toMatchObject({ code: "images_unsupported" });
    expect([images(0), images(mock.requests.length - 1)]).toEqual([3, 1]);
  });
  it("fails with a reason when the provider breaks off before the first look", async () => {
    mock.setAnswer(() => ({ garments, looks: [look("A", ["t0", "p0", "s0"])] }));
    mock.setMode("breaks_off");
    await expect(recreate()).rejects.toMatchObject({ name: "AiError", code: "unreachable" });
  });
  it("keeps the first answer, with its own garments, when the second one breaks off", async () => {
    mock.setAnswer((data) => {
      if (!data.rejected.length) return { garments, looks: [look("Ohne Schuhe", ["t0", "p0"])] };
      mock.setMode("breaks_off");
      return { garments: [seen("Hut", "accessory"), ...garments], looks: [] };
    });
    const { looks } = await recreate();
    expect(looks.map((l) => l.lines.map((line) => line.name))).toEqual([["Shirt", "Hose", "Schuhe"]]);
  });
  it("stops when the person leaves", async () => {
    mock.setMode("slow");
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 100);
    await expect(recreate({ signal: stop.signal })).rejects.toMatchObject({ code: "timeout" });
  });
});
