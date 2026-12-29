import { describe, expect, it } from "vitest";
import { sharedLink } from "@/lib/domain/share";

describe("the link in what another app shares", () => {
  it.each([
    ["https://shop.example/shirt?color=navy", "https://shop.example/shirt?color=navy"],
    ["Look at this: https://shop.example/shirt.", "https://shop.example/shirt"],
    ["Hemd (https://shop.example/hemd), 39 €\nhttps://other.example/", "https://shop.example/hemd"],
    ["http://shop.example/shirt", "https://shop.example/shirt"],
    ["http://localhost:3000/x https://shop.example/a", "https://shop.example/a"],
  ])("%s", (words, link) => expect(sharedLink(words)).toBe(link));
  it.each(["", "Navy shirt from shop.example", "javascript:alert(1)", "https://user:secret@shop.example/"])("none in %j", (words) => expect(sharedLink(words)).toBeNull());
});
