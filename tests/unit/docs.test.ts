import { expect, it } from "vitest";
import { LOCALE_LIST } from "@/i18n/config";
import { docsUrl } from "@/lib/docs";

it("leads to the documentation in the language of the person", () => {
  expect(docsUrl("de")).toBe("https://docs.outfitnoise.app/de");
  expect(docsUrl("en", "ai")).toBe("https://docs.outfitnoise.app/en/ai/connect");
  for (const locale of LOCALE_LIST) expect(docsUrl(locale, "firstSetup")).toBe(`https://docs.outfitnoise.app/${locale}/getting-started/first-setup`);
});
