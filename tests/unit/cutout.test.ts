import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAiClient } from "@/lib/ai/client";
import { editPicture } from "@/lib/ai/image-edit";
import { canEditPictures } from "@/lib/ai/search-dialect";
import { cutEvenBackground } from "@/lib/media/cutout";
import { startMockProvider, type MockProvider } from "@/tests/support/mock-provider";
import { openPolicy } from "./ai/open-policy";

const scene = (background: string, svg: string) => sharp({ create: { width: 200, height: 200, channels: 3, background } }).composite([{ input: Buffer.from(`<svg width="200" height="200">${svg}</svg>`) }]).png().toBuffer();
const shirt = '<rect x="50" y="50" width="100" height="100" fill="#204060"/>';
const at = async (png: Buffer, x: number, y: number) => [...(await sharp(png).ensureAlpha().extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer())];

describe("cutEvenBackground", () => {
  it("removes what touches the border and keeps the garment's own pixels, a white print included", async () => {
    const cut = (await cutEvenBackground(await scene("#fafafa", `${shirt}<rect x="80" y="80" width="30" height="30" fill="#fafafa"/>`)))!;
    expect((await at(cut, 5, 5))[3]).toBe(0);
    expect(await at(cut, 60, 60)).toEqual([0x20, 0x40, 0x60, 255]);
    expect(await at(cut, 95, 95)).toEqual([0xfa, 0xfa, 0xfa, 255]);
  });
  it("leaves uneven backgrounds alone", async () => {
    expect(await cutEvenBackground(await scene("#fafafa", `<rect width="200" height="90" fill="#806040"/>${shirt}`))).toBeNull();
  });
  it("accepts a garment that touches one edge a little", async () => {
    expect(await cutEvenBackground(await scene("#fafafa", '<rect x="70" y="40" width="60" height="160" fill="#204060"/>'))).not.toBeNull();
  });
  it("keeps a picture that is transparent already", async () => {
    const png = await sharp({ create: { width: 60, height: 60, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: { create: { width: 30, height: 30, channels: 4, background: "#ffffff" } } }]).png().toBuffer();
    expect((await at((await cutEvenBackground(png))!, 30, 30))).toEqual([255, 255, 255, 255]);
  });
});

it("offers picture editing only with a named model at a provider that has it", () => {
  expect(canEditPictures({ baseUrl: "https://api.openai.com/v1", imageModel: "" })).toBe(false);
  expect(canEditPictures({ baseUrl: "https://ai.example/v1", imageModel: "m" })).toBe(false);
  expect(canEditPictures({ baseUrl: "https://openrouter.ai/api/v1", imageModel: "m" })).toBe(true);
});

describe("editPicture", () => {
  const photo = Buffer.from("jpeg");
  let mock: MockProvider;
  beforeAll(async () => { mock = await startMockProvider(); });
  afterAll(() => mock.close());
  beforeEach(() => mock.setMode("ok"));
  const used: unknown[] = [];
  const ask = (dialect: "openai" | "openrouter", imageModel = "bild") =>
    editPicture({ ...createAiClient({ baseUrl: mock.baseUrl, visionModel: "v", textModel: "t", imageModel, apiKey: "sk-test-0123456789" }, openPolicy), onUsage: async (...n) => { used.push(n); } }, dialect, "Regeln", photo);
  const url = `data:image/jpeg;base64,${photo.toString("base64")}`;

  it("asks each provider in its own wording and takes pictures larger than a normal answer", async () => {
    const large = Buffer.alloc(3 * 1024 * 1024, 7);
    mock.setPicture(large);
    expect((await ask("openai")).equals(large)).toBe(true);
    expect(mock.requests[0]).toMatchObject({ path: "/v1/images/edits", body: { model: "bild", background: "transparent", output_format: "webp", images: [{ image_url: url }] } });
    await ask("openrouter");
    expect(mock.requests[1]).toMatchObject({ path: "/v1/images", body: { input_references: [{ type: "image_url", image_url: { url } }] } });
    expect(used).toContainEqual([300, 1000]);
  });
  it("says so when the model cannot do it, and asks nobody without a model", async () => {
    mock.setPicture(null);
    await expect(ask("openai")).rejects.toMatchObject({ code: "edit_unsupported" });
    mock.setMode("ok");
    await expect(ask("openai", "")).rejects.toMatchObject({ code: "not_configured" });
    expect(mock.requests).toHaveLength(0);
  });
});
