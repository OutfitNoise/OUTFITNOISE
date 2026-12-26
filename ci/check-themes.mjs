// The themes: complete, valid, readable. Rules and how to add one: docs/design/themes.md.
//   node ci/check-themes.mjs [contract] [contrast]     both without a name
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { tsImport } from "tsx/esm/api";
import { finish, isMain, json } from "./util.mjs";

export const MODES = ["light", "dark"];
const SCOPE = /^\[data-theme(?:="([\w-]+)")?\]$/;

/** Splits at a character that stands outside of brackets and quotes. */
function split(text, at) {
  const parts = [""];
  let [depth, quote] = [0, ""];
  for (const c of text) {
    if (quote) { if (c === quote) quote = ""; } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++; else if (c === ")") depth--;
    if (c === at && !depth && !quote) parts.push(""); else parts[parts.length - 1] += c;
  }
  return parts;
}

/** The custom properties of a file: selector -> Map(name -> value). Selectors other than a theme are a problem, except the modes in base.css. */
export function parseCss(css, name) {
  const [blocks, problems] = [new Map(), []];
  for (const [, selector, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const s = selector.trim();
    if (/^\[data-mode="(light|dark|system)"\]$/.test(s)) continue;
    if (!SCOPE.test(s)) { problems.push(`${name}: only [data-theme] may stand here, found "${s}"`); continue; }
    const tokens = blocks.get(s) ?? new Map();
    for (const declaration of split(body, ";").map((d) => d.trim()).filter(Boolean)) {
      const colon = declaration.indexOf(":");
      const [key, value] = [declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()];
      if (!key.startsWith("--")) problems.push(`${name}: ${key} is no token`);
      else if (tokens.has(key.slice(2))) problems.push(`${name}: ${key} stands there twice`);
      else tokens.set(key.slice(2), value);
    }
    blocks.set(s, tokens);
  }
  return { blocks, problems };
}

/** The value of a token in one mode, with every var() and light-dark() replaced. Throws on a missing name or a circle. */
export function resolve(tokens, name, mode, path = []) {
  if (path.includes(name)) throw new Error(`circle ${[...path, name].map((n) => `--${n}`).join(" -> ")}`);
  if (!tokens.has(name)) throw new Error(path.length ? `--${path.at(-1)} points to --${name}, which does not exist` : `--${name} is missing`);
  const walk = (value) => {
    const start = value.search(/\b(?:var|light-dark)\(/);
    if (start < 0) return value;
    let [end, depth] = [value.indexOf("(", start), 0];
    const open = end;
    do { if (value[end] === "(") depth++; if (value[end] === ")") depth--; end++; } while (depth && end < value.length);
    if (depth) throw new Error(`--${name} has an open bracket`);
    const inside = split(value.slice(open + 1, end - 1), ",").map((p) => p.trim());
    let replaced;
    if (value.startsWith("light-dark", start)) {
      if (inside.length !== 2) throw new Error(`--${name}: light-dark() needs two values`);
      replaced = walk(inside[mode === "light" ? 0 : 1]);
    } else replaced = resolve(tokens, inside[0].slice(2), mode, [...path, name]);
    return value.slice(0, start) + replaced + walk(value.slice(end));
  };
  return walk(tokens.get(name));
}

const LENGTH = /^(?:0|-?\d*\.?\d+(?:px|rem|em|%))$/;
const VALID = {
  color: /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|color-mix\(in srgb, #[\da-f]{6} \d+%, transparent\))$/i,
  font: /^(?:"[^"]+"|[\w-]+)(?:, (?:"[^"]+"|[\w-]+))*, (?:sans-serif|serif|monospace)$/,
  number: /^\d*\.?\d+$/,
  length: LENGTH,
  transform: /^(?:none|uppercase|lowercase|capitalize)$/,
  time: /^\d+ms$/,
  easing: /^cubic-bezier\((?:-?[\d.]+, ){3}-?[\d.]+\)$/,
  image: /^(?:none|(?:url\("data:image\/svg\+xml,|(?:linear|radial|repeating-linear)-gradient\().*)$/s,
};
const shadowIsValid = (value) => split(value, ",").every((layer) => {
  const parts = layer.trim().split(/\s+/).filter((p) => p !== "inset");
  const colors = parts.filter((p) => VALID.color.test(p));
  const lengths = parts.filter((p) => LENGTH.test(p));
  return colors.length === 1 && lengths.length >= 2 && lengths.length <= 4 && colors.length + lengths.length === parts.length;
});
const isValid = (kind, value) => (kind === "shadow" ? shadowIsValid(value) : VALID[kind].test(value));

/** Missing, unknown, wrong and circular tokens of one theme. */
export function checkTokens(id, tokens, kinds) {
  const problems = [];
  for (const name of tokens.keys()) if (!kinds.has(name)) problems.push(`${id}: --${name} is not in themes/tokens.ts`);
  for (const [name, kind] of kinds) for (const mode of MODES) {
    try {
      const value = resolve(tokens, name, mode);
      if (!isValid(kind, value)) problems.push(`${id} ${mode}: --${name} is no valid ${kind}: ${value.slice(0, 80)}`);
    } catch (error) { problems.push(`${id} ${mode}: ${error.message}`); }
  }
  return problems;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
export function checkContrast(id, tokens, rules) {
  const problems = [];
  for (const [least, list] of rules) for (const [fronts, grounds] of list) for (const front of fronts) for (const ground of grounds) for (const mode of MODES) {
    const [a, b] = [resolve(tokens, front, mode), resolve(tokens, ground, mode)];
    if (!/^#[\da-f]{6}$/i.test(a) || !/^#[\da-f]{6}$/i.test(b)) { problems.push(`${id} ${mode}: --${front} on --${ground} cannot be measured (${a}, ${b})`); continue; }
    const ratio = contrast(a, b);
    if (ratio < least) problems.push(`${id} ${mode}: --${front} ${a} on --${ground} ${b} has ${ratio.toFixed(2)}:1, needs ${least}:1`);
  }
  return problems;
}

/** Everything around the tokens: registry, fonts, texts, preview colours. */
export function checkRegistry({ themes, tokensOf, folders, index, fontFiles, fontCss, messages, modes, exists = existsSync }) {
  const problems = [];
  const ids = Object.keys(themes);
  for (const folder of folders) if (!ids.includes(folder)) problems.push(`themes/${folder}: not in themes/registry.ts`);
  const seen = { id: new Set(), name: new Set() };
  for (const [key, theme] of Object.entries(themes)) {
    if (theme.id !== key || !/^[a-z]{2,20}$/.test(key)) problems.push(`${key}: the id must be the name in the registry, 2 to 20 small letters`);
    for (const what of ["id", "name"]) { if (seen[what].has(theme[what])) problems.push(`${key}: the ${what} ${theme[what]} exists twice`); seen[what].add(theme[what]); }
    if (!modes.includes(theme.defaultMode)) problems.push(`${key}: unknown default mode ${theme.defaultMode}`);
    if (!index.includes(`"./${key}/theme.css"`)) problems.push(`${key}: themes/index.css does not import its theme.css`);
    for (const [locale, all] of Object.entries(messages)) if (!all.themes?.[key]?.description || !all.themes?.[key]?.subtitle) problems.push(`${key}: messages/${locale}.json has no themes.${key}.subtitle and description`);
    const tokens = tokensOf[key];
    if (!tokens) { problems.push(`${key}: themes/${key}/theme.css is missing`); continue; }
    for (const mode of MODES) {
      const css = ["background", "surface", "foreground", "primary"].map((n) => resolve(tokens, n, mode));
      if (css.join() !== theme.previewColors[mode].join()) problems.push(`${key} ${mode}: previewColors in config.ts differ from theme.css (${css.join(", ")})`);
    }
    for (const [use, family] of Object.entries(theme.fonts)) {
      const files = fontFiles[family];
      if (!files) { problems.push(`${key}: the font ${family} is not in themes/fonts.ts`); continue; }
      const value = resolve(tokens, `font-${use}`, "light");
      if (!value.startsWith(`"${family}", "${family} Fallback", `)) problems.push(`${key}: --font-${use} must start with "${family}", "${family} Fallback"`);
      if (!fontCss.includes(`font-family: "${family} Fallback"`)) problems.push(`${key}: themes/fonts.css has no fallback for ${family}`);
      for (const file of files) if (!exists(`public/fonts/v1/${file}.woff2`) || !fontCss.includes(`/fonts/v1/${file}.woff2`)) problems.push(`${key}: the file ${file}.woff2 is missing or not declared`);
      if (!exists(`public/fonts/v1/licences/${family.toLowerCase().replaceAll(" ", "-")}.txt`)) problems.push(`${key}: the licence of ${family} is missing`);
    }
  }
  if (/url\((?!"\/fonts\/)/.test(fontCss)) problems.push("themes/fonts.css: a font comes from another host");
  return problems;
}

export async function load() {
  const [{ THEMES }, { FONT_FILES }, tokens, { APPEARANCE_MODES }] = await Promise.all(["registry", "fonts", "tokens", "types"].map((f) => tsImport(`../themes/${f}.ts`, import.meta.url)));
  const read = (f) => readFileSync(f, "utf8");
  const base = parseCss(read("themes/base.css"), "themes/base.css");
  const [tokensOf, problems] = [{}, [...base.problems]];
  const folders = readdirSync("themes", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  for (const id of folders.filter((f) => existsSync(`themes/${f}/theme.css`))) {
    const own = parseCss(read(`themes/${id}/theme.css`), `themes/${id}/theme.css`);
    problems.push(...own.problems, ...[...own.blocks.keys()].filter((s) => s !== `[data-theme="${id}"]`).map((s) => `themes/${id}/theme.css: ${s} belongs to another theme`));
    tokensOf[id] = new Map([...(base.blocks.get("[data-theme]") ?? []), ...(own.blocks.get(`[data-theme="${id}"]`) ?? [])]);
  }
  const messages = Object.fromEntries(["en", "de"].map((l) => [l, json(`messages/${l}.json`)]));
  return { themes: THEMES, tokensOf, folders, problems, kinds: tokens.KIND_OF, rules: [[4.5, tokens.TEXT_ON], [3, tokens.SHAPE_ON]], modes: APPEARANCE_MODES, messages, fontFiles: FONT_FILES, fontCss: read("themes/fonts.css"), index: read("themes/index.css") };
}

if (isMain(import.meta.url)) {
  const wanted = process.argv.slice(2);
  const all = await load();
  const problems = [...all.problems];
  const complete = Object.entries(all.tokensOf).flatMap(([id, tokens]) => checkTokens(id, tokens, all.kinds));
  problems.push(...complete);
  // Without a complete contract nothing else can be measured.
  if (!complete.length) {
    if (!wanted.length || wanted.includes("contract")) problems.push(...checkRegistry(all));
    if (!wanted.length || wanted.includes("contrast")) problems.push(...Object.entries(all.tokensOf).flatMap(([id, tokens]) => checkContrast(id, tokens, all.rules)));
  }
  finish(problems, `${Object.keys(all.themes).length} themes with ${all.kinds.size} tokens each in light and dark: ${wanted.join(" and ") || "contract and contrast"} checked.`);
}
