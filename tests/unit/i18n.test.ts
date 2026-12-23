import { describe, expect, it } from "vitest";
import { DEFAULT_LOCALE, fromAcceptLanguage, matchLocale, resolveLocale } from "@/i18n/config";
import { countryName, formatterFor, listOf } from "@/i18n/format";
import { pickMessages } from "@/i18n/messages";
import { say, saidOf, Told } from "@/i18n/said";
import { translatorFor } from "@/i18n/translator";
import { parsePrice } from "@/lib/domain/price";
import { canonical, spellings } from "@/lib/domain/vocabulary";
import { capitalized, wordFor } from "@/lib/domain/words";

/** Intl writes narrow and non-breaking spaces. */
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

describe("the language", () => {
  it.each([
    [{ saved: "de", cookie: "en", acceptLanguage: "en" }, "de"], [{ cookie: "de", acceptLanguage: "en" }, "de"], [{ acceptLanguage: "fr-FR, de-AT;q=0.8, en;q=0.5" }, "de"],
    [{ saved: "fr", cookie: "tlh", acceptLanguage: "de" }, "de"], [{ acceptLanguage: "fr" }, DEFAULT_LOCALE], [{}, "en"],
  ])("of %j is %s", (from, locale) => { expect(resolveLocale(from)).toBe(locale); });
  it("reads weights and survives nonsense", () => {
    expect(fromAcceptLanguage("de;q=0.2, en-GB;q=0.9")).toBe("en");
    expect(fromAcceptLanguage("de;q=0, *")).toBeNull();
    expect(fromAcceptLanguage(";;q=x,,,")).toBeNull();
    for (const tag of ["constructor", "__proto__", "", null]) expect(matchLocale(tag)).toBeNull();
  });
});

describe("formats", () => {
  const at = "2026-12-23T17:05:00Z";
  const of = (locale: string, formats = {}, timeZone = "Europe/Berlin") => formatterFor({ locale, formats, timeZone });
  it("follow the language, until the person chooses a region or a detail", () => {
    expect([of("de").day(at), of("en").day(at), of("en", { region: "US" }).day(at)]).toEqual(["23.12.2026", "23/12/2026", "12/23/2026"]);
    expect([of("en", { dateOrder: "ymd" }).day(at), of("de", { dateOrder: "dmy" }).day(at)]).toEqual(["2026-12-23", "23.12.2026"]);
    expect([of("de").time(at), plain(of("de", { hourCycle: "h12" }).time(at)), of("en", {}, "America/New_York").time(at)]).toEqual(["18:05", "6:05 PM", "12:05"]);
  });
  it("never move a plain day into another time zone", () => {
    expect(of("en", {}, "Pacific/Auckland").day("2026-12-23")).toBe("23/12/2026");
    expect(of("en", {}, "Pacific/Pago_Pago").day("2026-12-23")).toBe("23/12/2026");
  });
  it("name the day a person has at that moment, in their words", () => {
    const late = "2026-12-23T23:30:00Z"; // already Christmas Eve in Berlin
    const names = (locale: string, zone: string) => { const f = of(locale, {}, zone); return [f.longDay(late), f.shortDay(late), f.monthDay(late), f.fullDay(late), f.shortMonthDay(late), f.shortMonth(late), f.weekTime(late), f.dateTime(late)].map(plain); };
    expect(names("de", "Europe/Berlin")).toEqual(["Donnerstag, 24. Dezember", "Do., 24. Dez.", "24. Dezember", "24. Dezember 2026", "24. Dez.", "Dez. 2026", "Do., 00:30", "24.12.2026, 00:30"]);
    expect(names("en", "UTC")).toEqual(["Wednesday 23 December", "Wed 23 Dec", "23 December", "23 December 2026", "23 Dec", "Dec 2026", "Wed 23:30", "23/12/2026, 23:30"]);
  });
  it("write numbers and countries", () => {
    expect([of("de").number(1234.5), of("en").number(1234.5), of("en", { region: "DE" }).number(1234.5)]).toEqual(["1.234,5", "1,234.5", "1.234,5"]);
    expect([countryName("de", "AT"), countryName("en", "AT")]).toEqual(["Österreich", "Austria"]);
  });
  it("write the same euros and degrees in every language, and take back what was typed", () => {
    expect([plain(of("de").price(129950)), of("en").price(129950)]).toEqual(["1.299,50 €", "€1,299.50"]);
    const us = of("en", { region: "US" });
    expect([us.degrees(20), of("en").degrees(20), us.toCelsius(68)]).toEqual([68, 20, 20]);
    expect(us.measure(us.fromMeasure(71, "cm"), "cm")).toEqual({ value: 70.9, unit: "in" });
    expect(of("de").measure(181, "cm")).toEqual({ value: 181, unit: "cm" });
  });
  it.each([["12,50", 1250], ["12.5", 1250], ["1.299", 129900], ["1.299,00", 129900], ["1,299.99", 129999], ["1 299", 129900], ["40", 4000]])("read the price %s", (text, cents) => { expect(parsePrice(text)).toBe(cents); });
  it("do not take words for a price", () => { expect(parsePrice("viel")).toBeNaN(); });
});

describe("messages", () => {
  it("send a browser only the areas it asked for, in one language", () => {
    const sent = pickMessages("de", ["common"]);
    expect(Object.keys(sent)).toEqual(["common"]);
    expect(sent.common!.close).toBe("Schließen");
  });
  it("that wait on the screen follow the language, and what a server wrote stays", () => {
    const said = saidOf(new Told({ key: "errors.photoTooLarge", values: { max: 8 } }), "other");
    expect([say(translatorFor("en"), said), say(translatorFor("de"), said)]).toEqual([expect.stringContaining("8 MB are allowed"), expect.stringMatching(/8 MB/)]);
    expect(say(translatorFor("en"), said)).not.toBe(say(translatorFor("de"), said));
    expect(saidOf(new Error("stack for developers"), { key: "common.failed" })).toEqual({ key: "common.failed" });
    expect(say(translatorFor("en"), saidOf(new Told("Schon übersetzt"), ""))).toBe("Schon übersetzt");
  });
});

describe("words", () => {
  const [en, de] = [translatorFor("en"), translatorFor("de")];
  it("of any language lead to the same id, and back to the word of the reader", () => {
    for (const word of ["navy", "Dunkelblau", " NAVY "]) expect(canonical("colors", word)).toBe("navy");
    expect([wordFor(en, "colors", "dark_green"), wordFor(de, "colors", "dark_green")]).toEqual([expect.stringMatching(/green/i), "dunkelgrün"]);
    expect(spellings("materials", "wool")).toEqual(expect.arrayContaining(["wool", "wolle"]));
  });
  it("of one's own stay as they were written", () => {
    expect(canonical("colors", "Altrosa")).toBe("Altrosa");
    expect(wordFor(en, "colors", "Altrosa")).toBe("Altrosa");
    expect(capitalized(wordFor(de, "colors", "navy"))).toBe("Dunkelblau");
    for (const word of ["constructor", "a.b"]) expect(wordFor(de, "colors", word)).toBe(word);
  });
  it("make a list that reads well in both languages", () => {
    expect([listOf(en, ["a", "b", "c"]), listOf(de, ["a", "b", "c"])]).toEqual(["a, b and c", "a, b und c"]);
  });
});
