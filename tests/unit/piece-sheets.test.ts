import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mostSheets, pieceSheets } from "@/lib/server/piece-sheets";
import { readVariant } from "@/lib/media/store";
import type { WardrobeItem } from "@/lib/server/wardrobe";

vi.mock("@/lib/media/store", () => ({ readVariant: vi.fn() }));

// Best first, as the app hands them over: the shoes are at the end of the sheets, but not at the end of the list.
const pieces = Array.from({ length: 110 }, (_, i) => ({ id: `piece-${i}`, category: i % 10 ? "top" : "shoes", mediaId: `media-${i}`, hasCutout: false, crop: null }) as unknown as WardrobeItem);

describe("pictures of the pieces for the AI", () => {
  beforeEach(async () => {
    const data = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#336699" } }).jpeg().toBuffer();
    vi.mocked(readVariant).mockReset().mockResolvedValue({ data } as Awaited<ReturnType<typeof readVariant>>);
  });
  it("stay below the limit of the provider and leave out the last pieces, not one kind of them", async () => {
    const { sheets, numbers } = await pieceSheets("person", pieces, mostSheets("https://api.groq.com/openai/v1"));
    expect(sheets).toHaveLength(3);
    expect([...numbers.keys()].sort()).toEqual(pieces.slice(0, 60).map(({ id }) => id).sort());
    expect(numbers.get("piece-50")).toBeGreaterThan(54);
  });
  it("are five sheets for everyone else", async () => {
    for (const address of ["https://api.openai.com/v1", "http://192.168.1.5:11434/v1", "https://api.groq.com.example.org/v1"]) expect(mostSheets(address)).toBe(5);
    expect((await pieceSheets("person", pieces, 5)).sheets).toHaveLength(5);
  });
  it("are not even read when the person did not allow them", async () => {
    expect(await pieceSheets("person", pieces, 0)).toEqual({ sheets: [], numbers: new Map() });
    expect(readVariant).not.toHaveBeenCalled();
  });
});
