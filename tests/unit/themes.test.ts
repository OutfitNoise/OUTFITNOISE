import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript module without types
import { checkContrast, checkRegistry, checkTokens, contrast, load, parseCss, resolve } from "@/ci/check-themes.mjs";
import { fontsToPreload } from "@/themes/fonts";
import { DEFAULT_APPEARANCE, isAppearanceMode, isThemeId, readAppearance, THEME_IDS, THEMES, toAppearance, writeAppearance } from "@/themes/registry";

describe("the registry", () => {
  it("lets only registered names through", () => {
    for (const id of THEME_IDS) expect(isThemeId(id)).toBe(true);
    for (const bad of ["", "NOISE", "constructor", "__proto__", "toString", "noise ", "../noise", 7, null, undefined, {}]) expect(isThemeId(bad)).toBe(false);
    for (const bad of ["", "auto", "toString", null, 1]) expect(isAppearanceMode(bad)).toBe(false);
  });
  it("reads what it wrote and nothing else", () => {
    for (const theme of THEME_IDS) for (const mode of ["light", "dark", "system"] as const) expect(readAppearance(writeAppearance({ theme, mode }))).toEqual({ theme, mode });
    for (const bad of [undefined, null, 5, "", "gone.dark", "noise.dark.more", "javascript:alert(1)", "__proto__.dark"]) expect(readAppearance(bad)).toBeNull();
  });
  it("gives an unknown mode the one the theme was made for, and an unknown theme nothing", () => {
    expect(toAppearance("blush", "sepia")).toEqual({ theme: "blush", mode: "light" });
    expect(toAppearance("pure", null)).toEqual({ theme: "pure", mode: "system" });
    expect(toAppearance("gone", "light")).toBeNull();
    expect(DEFAULT_APPEARANCE).toEqual({ theme: "noise", mode: "dark" });
  });
  it("preloads the fonts of one theme and of the logo only", () => {
    const vogue = fontsToPreload("vogue");
    expect(vogue.some((f) => f.includes("cormorant"))).toBe(true);
    expect(vogue.some((f) => f.includes("exo-2"))).toBe(true);
    expect(vogue.some((f) => /anton|inter|sora|fraunces/.test(f))).toBe(false);
    for (const id of THEME_IDS) expect(new Set(fontsToPreload(id)).size).toBe(fontsToPreload(id).length);
  });
});

describe("the theme check of the pipeline", () => {
  type Tokens = Map<string, string>;
  let all: { tokensOf: Record<string, Tokens>; kinds: Map<string, string>; rules: unknown; themes: typeof THEMES; messages: Record<string, { themes: Record<string, unknown> }> };
  beforeAll(async () => { all = await load(); });
  const changed = (change: (tokens: Tokens) => void) => { const copy = new Map(all.tokensOf.blush); change(copy); return checkTokens("blush", copy, all.kinds).join("\n"); };

  it("finds a missing, an unknown, a wrong and a circular token", () => {
    expect(changed(() => {})).toBe("");
    expect(changed((t) => t.delete("border"))).toMatch(/--border/);
    expect(changed((t) => t.set("brder", "#000000"))).toMatch(/--brder is not in/);
    expect(changed((t) => t.set("primary", "tomato"))).toMatch(/--primary is no valid color/);
    expect(changed((t) => t.set("primary", "url(https://evil.example/x)"))).toMatch(/no valid color/);
    expect(changed((t) => { t.set("accent", "var(--ring)"); t.set("ring", "var(--accent)"); })).toMatch(/circle/);
  });
  it("measures light and dark on their own", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
    const pale = new Map(all.tokensOf.blush).set("foreground", "light-dark(#dddddd, #ffffff)");
    const found = checkContrast("blush", pale, all.rules).join("\n");
    expect(found).toMatch(/blush light: --foreground #dddddd/);
    expect(found).not.toMatch(/blush dark: --foreground /);
  });
  it("finds a theme without texts and preview colours that lie", () => {
    const themes = { ...all.themes, blush: { ...all.themes.blush, previewColors: all.themes.noise.previewColors } };
    const messages = { ...all.messages, de: { themes: { ...all.messages.de.themes, earth: undefined } } };
    const found = checkRegistry({ ...all, themes, messages }).join("\n");
    expect(found).toMatch(/blush light: previewColors/);
    expect(found).toMatch(/earth: messages\/de\.json/);
  });
  it("lets no other rule hide in a theme file", () => {
    expect(parseCss('.button { color: red }', "x").problems.join()).toMatch(/only \[data-theme\]/);
    expect(parseCss('[data-theme="x"] { color: red; --a: 1; --a: 2 }', "x").problems).toHaveLength(2);
    expect(resolve(new Map([["a", "light-dark(var(--b), #000)"], ["b", "#fff"]]), "a", "light")).toBe("#fff");
  });
  it("agrees with the names that the database accepts", () => {
    const pattern = new RegExp(readFileSync("db/migrations/0012_appearance.sql", "utf8").match(/theme_id ~ '([^']+)'/)![1]);
    for (const id of THEME_IDS) expect(id).toMatch(pattern);
  });
});
