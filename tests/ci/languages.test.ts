// The checks for translations and documents find what they promise to find. Each case puts one fault into a small input.
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript module without types
import { applyExceptions, checkMessages, findTexts, unusedKeys } from "@/ci/check-i18n.mjs";
// @ts-expect-error plain JavaScript module without types
import { anchors, checkEnglish, checkLinks, compareReadmes, missingVariables } from "@/ci/check-docs.mjs";

const problemsOf = (en: string, de: string, languages = ["en", "de"]) => checkMessages({ en, de }, languages).problems.join("\n");
const table = (o: object) => JSON.stringify(o);

describe("message files", () => {
  it("accept the same keys with the same placeholders, also with other plural branches", () => {
    expect(problemsOf(table({ a: { b: "{n, plural, one {# piece} other {# pieces}} for {name}" } }), table({ a: { b: "{n, plural, =0 {Nichts} one {# Teil} other {# Teile}} für {name}" } }))).toBe("");
  });
  it("refuse a missing, additional, empty or duplicate key", () => {
    expect(problemsOf(table({ a: "x", b: "y" }), table({ a: "x" }))).toBe("messages/de.json: b is missing");
    expect(problemsOf(table({ a: "x" }), table({ a: "x", c: "z" }))).toBe("messages/de.json: c does not exist in English");
    expect(problemsOf(table({ a: "x" }), table({ a: " " }))).toBe("messages/de.json: a is empty");
    expect(problemsOf(table({ a: "x" }), '{"a":"x",\n"a":"y"}')).toMatch(/de\.json:2: DUPLICATE_KEY/);
  });
  it("refuse other placeholders, tags and broken ICU", () => {
    expect(problemsOf(table({ a: "Hi {name}" }), table({ a: "Hallo {nme}" }))).toMatch(/placeholders \[nme\], English has \[name\]/);
    expect(problemsOf(table({ a: "<b>x</b>" }), table({ a: "x" }))).toMatch(/English has \[<b>\]/);
    expect(problemsOf(table({ a: "{n, plural, other {#}}" }), table({ a: "viele" }))).toMatch(/English has \[n\]/);
    expect(problemsOf(table({ a: "x" }), table({ a: "{n, plural, one {#}}" }))).toMatch(/no valid ICU message/);
  });
  it("refuse a language without a file and a file without a language", () => {
    expect(problemsOf(table({ a: "x" }), table({ a: "x" }), ["en", "de", "fr"])).toMatch(/fr\.json is missing/);
    expect(problemsOf(table({ a: "x" }), table({ a: "x" }), ["en"])).toMatch(/de\.json: i18n\/config\.ts does not list/);
  });
  it("name keys that nothing uses, but not those of a template", () => {
    expect(unusedKeys(["a.one", "a.two", "b.c", "d"], ['t("d")', "t(`a.${id}`)"])).toEqual(["b.c"]);
  });
});

describe("fixed texts in the code", () => {
  const texts = (code: string, name = "components/a.tsx") => findTexts(name, code).map((f: { text: string }) => f.text);
  it("are found in elements, spoken attributes, conditions and messages", () => {
    expect(texts("const a = <p>Save outfit</p>;")).toEqual(["Save outfit"]);
    expect(texts('const a = <button aria-label="Close" className="flex gap-2" />;')).toEqual(["Close"]);
    expect(texts('const a = <p>{open ? "Hide" : "Show"}</p>;')).toEqual(["Hide", "Show"]);
    expect(texts('return { ok: false, error: "Bitte prüfe die Angabe" };', "lib/a.ts")).toEqual(["Bitte prüfe die Angabe"]);
    expect(texts("const a = `Noch ${n} Teile für heute`;", "lib/a.ts")).toEqual(["Teile für heute"]);
  });
  it("leave keys, classes, brands, errors for developers and logs alone", () => {
    expect(texts('const a = <p title={t("a.b")} className="Big Text">OUTFITNOISE {t("today.wear")}</p>;')).toEqual([]);
    expect(texts('throw new Error("The key is missing here");\nconsole.warn("The mail was not sent");', "lib/a.ts")).toEqual([]);
  });
  it("may stay only with a documented exception that is still needed", () => {
    const found = [{ file: "a.tsx", line: 3, text: "Old Money" }];
    const exception = { file: "a.tsx", text: "Old Money", reason: "Name of a style, the same in every language" };
    expect(applyExceptions(found, [exception])).toEqual([]);
    expect(applyExceptions(found, []).join()).toMatch(/a\.tsx:3: text outside/);
    expect(applyExceptions(found, [{ ...exception, reason: "ok" }]).join()).toMatch(/needs a reason/);
    expect(applyExceptions([], [exception]).join()).toMatch(/no longer needed/);
  });
});

describe("documents", () => {
  it("find links and anchors that lead nowhere", () => {
    const read = () => "# A title\n\n## Back & forth\n";
    const check = (text: string) => checkLinks("docs/a.md", text, read, (f: string) => f === "docs/b.md" || f === "README.md");
    expect(anchors(read())).toEqual(["a-title", "back--forth"]);
    expect(check("[ok](b.md#back--forth) [up](../README.md) [web](https://example.org/x)")).toEqual([]);
    expect(check("[gone](c.md)")).toHaveLength(1);
    expect(check("[gone](b.md#nowhere)").join()).toMatch(/no section #nowhere/);
    expect(check("```sh\n[x](gone.md)\n```\n")).toEqual([]);
    expect(check('<img src="gone.webp" alt=""> <a href="b.md">x</a> <a href="https://example.org">x</a>')).toHaveLength(1);
  });
  it("find a German section, but not a quoted German word", () => {
    expect(checkEnglish("a.md", "Die App startet nicht, wenn der Schlüssel fehlt oder das Format nicht passt.")).toHaveLength(1);
    expect(checkEnglish("a.md", "The button is called \"Speichern und weiter\" in German, and the batteries die in the cold.")).toEqual([]);
  });
  const en = "# X\n\n🌐 **English** | [Deutsch](./README.de.md)\n\n## Run\n\n```sh\npnpm dev # start\n```\n\n[ci](docs/ci.md) ![p](docs/assets/screenshots/en/a.webp)\n";
  const de = "# X\n\n🌐 [English](./README.md) | **Deutsch**\n\n## Starten\n\n```sh\npnpm dev # starten\n```\n\n[ci](docs/ci.md) ![p](docs/assets/screenshots/de/a.webp)\n";
  it("keep both READMEs in step", () => {
    expect(compareReadmes(en, de)).toEqual([]);
    expect(compareReadmes(en, de.replace("🌐 [English](./README.md) | **Deutsch**", "")).join()).toMatch(/README\.de\.md: the language switcher is missing/);
    expect(compareReadmes(en, de.replace("## Starten\n", "")).join()).toMatch(/other sections/);
    expect(compareReadmes(en, de.replace("pnpm dev", "pnpm start")).join()).toMatch(/code block 1 differs/);
    expect(compareReadmes(en, de.replace("docs/ci.md", "docs/x.md"))).toHaveLength(2);
    expect(compareReadmes(en, de.replace("de/a.webp", "de/b.webp"))).toHaveLength(2);
    const page = (language: string, name: string) => `\n[d](https://docs.outfitnoise.app/${language}/${name})\n`;
    expect(compareReadmes(en + page("en", "ai"), de + page("de", "ai"))).toEqual([]);
    expect(compareReadmes(en + page("en", "ai"), de + page("de", "faq"))).toHaveLength(2);
  });
  it("find an environment variable without a description", () => {
    const sources = { "lib/a.ts": 'process.env.KNOWN; required("DB_HOST")', "compose.yml": 'A: "${KNOWN:-1}" B: "${NEW_ONE:?}"', ".env.example": "KNOWN=\n# DB_HOST=\nTEMPLATE=1\n" };
    expect(missingVariables("| `KNOWN` | `DB_HOST` |", sources)).toEqual([expect.stringContaining("compose.yml: NEW_ONE"), expect.stringContaining(".env.example: TEMPLATE")]);
  });
});
