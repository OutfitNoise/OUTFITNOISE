import sharp from "sharp";
import { beforeEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { AiError } from "@/lib/ai/errors";
import { AI_LIMITS, consumeAiLimit } from "@/lib/ai/limits";
import { removeBackground } from "@/lib/ai/tasks";
import { mediaGc, mediaVariants } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { BadImageError, processPhoto } from "@/lib/media/process";
import { storePictures } from "@/lib/media/store";
import { previewCutout, removeCutout, saveCutout } from "@/lib/server/cutout";
import { setCrop } from "@/lib/server/items";
import { loadWardrobe } from "@/lib/server/wardrobe";
import { createTestItem, createTestUser } from "../support/users";

vi.mock("@/lib/ai/tasks", () => ({ removeBackground: vi.fn() }));
const scene = (more = "") => sharp({ create: { width: 300, height: 400, channels: 3, background: "#ffffff" } }).composite([{ input: Buffer.from(`<svg width="300" height="400">${more}<rect x="100" y="100" width="100" height="200" fill="#204060"/></svg>`) }]).png().toBuffer();
const UNEVEN = '<rect width="300" height="200" fill="#805030"/>';
const addPhoto = async (user: string, itemId: string, photo: Buffer) => storePictures(user, await processPhoto(photo), async () => ({ owner: { itemId }, result: null }));

let a: string, b: string, item: string;
beforeEach(async () => {
  [a, b] = [await createTestUser(), await createTestUser()];
  item = await createTestItem(a, {});
  await addPhoto(a, item, await scene());
  vi.mocked(removeBackground).mockReset();
});
const shown = async (user = a) => (await runAsUser(user, (tx) => loadWardrobe(tx)))[0];
const bytes = (picture: string) => Buffer.from(picture, "base64");

it("previews without storing, keeps the photo next to the agreed cutout, and goes back", async () => {
  const preview = (await previewCutout(a, item, false))!;
  expect(preview.aspect).toBeCloseTo(0.5, 1);
  expect(removeBackground).not.toHaveBeenCalled();
  expect((await shown()).hasCutout).toBe(false);
  // Agreeing twice replaces the first one, and its file is queued for deletion.
  expect(await saveCutout(a, item, preview.mediaId, bytes(preview.picture!), true)).toBe(true);
  const [first] = await runAsUser(a, (tx) => tx.select().from(mediaVariants).where(eq(mediaVariants.variant, "cutout")));
  expect(await shown()).toMatchObject({ hasCutout: true, aiCutout: true });
  expect(await saveCutout(a, item, preview.mediaId, bytes(preview.picture!), false)).toBe(true);
  expect(await shown()).toMatchObject({ hasCutout: true, aiCutout: false });
  expect(await runAsUser(a, (tx) => tx.$count(mediaGc, eq(mediaGc.fileName, first.fileName)))).toBe(1);
  await runAsUser(a, (tx) => removeCutout(tx, item));
  expect(await shown()).toMatchObject({ hasCutout: false, mediaId: preview.mediaId });
  expect(await runAsUser(a, (tx) => tx.$count(mediaVariants))).toBe(3);
});

it("counts saving before it reads the picture", async () => {
  const { mediaId, picture } = (await previewCutout(a, item, false))!;
  for (let i = 1; i < AI_LIMITS.pictures.hour; i++) await consumeAiLimit(a, "pictures");
  await expect(saveCutout(a, item, mediaId, bytes(picture!), false)).rejects.toMatchObject({ code: "limit_reached" });
});

it("asks the AI only on request, and only with the chosen part of the photo", async () => {
  await addPhoto(a, item, await scene(UNEVEN));
  expect((await previewCutout(a, item, false))!.picture).toBeNull();
  await runAsUser(a, (tx) => setCrop(tx, item, { x: 0.25, y: 0.2, width: 0.5, height: 0.6 }));
  vi.mocked(removeBackground).mockResolvedValue(await scene());
  expect((await previewCutout(a, item, true))!.picture).toEqual(expect.any(String));
  expect(await sharp(vi.mocked(removeBackground).mock.lastCall![1]).metadata()).toMatchObject({ width: 150, height: 240 });
  // A picture that still has its room, or no picture at all, is no cutout.
  vi.mocked(removeBackground).mockResolvedValue(await scene(UNEVEN));
  await expect(previewCutout(a, item, true)).rejects.toMatchObject({ code: "edit_unsupported" });
  vi.mocked(removeBackground).mockResolvedValue(Buffer.from("kein Bild"));
  await expect(previewCutout(a, item, true)).rejects.toBeInstanceOf(AiError);
});

it("refuses other people, replaced photos and pictures without transparency", async () => {
  const { mediaId, picture } = (await previewCutout(a, item, false))!;
  expect(await previewCutout(b, item, false)).toBeNull();
  expect(await saveCutout(b, item, mediaId, bytes(picture!), false)).toBe(false);
  await runAsUser(b, (tx) => removeCutout(tx, item));
  // The same person, but another garment.
  expect(await saveCutout(a, await createTestItem(a, {}), mediaId, bytes(picture!), false)).toBe(false);
  await expect(saveCutout(a, item, mediaId, await scene(), false)).rejects.toBeInstanceOf(BadImageError);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><rect x="20" y="20" width="50" height="50"/></svg>');
  await expect(saveCutout(a, item, mediaId, svg, false)).rejects.toBeInstanceOf(BadImageError);
  vi.mocked(removeBackground).mockResolvedValue(svg);
  await expect(previewCutout(a, item, true)).rejects.toMatchObject({ code: "invalid_output" });
  await addPhoto(a, item, await scene());
  expect(await saveCutout(a, item, mediaId, bytes(picture!), false)).toBe(false);
  expect((await runAsUser(a, (tx) => loadWardrobe(tx))).every((g) => !g.hasCutout)).toBe(true);
});
