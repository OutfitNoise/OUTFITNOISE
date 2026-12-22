// Rules that ESLint and TypeScript do not know: client-server borders, design tokens, logo, languages.
//   node ci/check-code.mjs
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { finish, git, isMain } from "./util.mjs";

const files = () => git("ls-files", "-co", "--exclude-standard").split("\n").filter((f) => existsSync(f));
const read = (f) => readFileSync(f, "utf8");

/** Target file of an "@/..." import, or null for packages. */
function target(spec) {
  if (!spec.startsWith("@/")) return null;
  const base = spec.slice(2);
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}.mjs`].find(existsSync) ?? null;
}

/** Code for the browser must not pull in server modules or read private settings. */
export function checkClientBorder(name, text, readFile = read) {
  if (!/^["']use client["']/m.test(text)) return [];
  const problems = [];
  for (const [, kind, spec] of text.matchAll(/^import\s+(type\s+)?[^;]*?from\s+["']([^"']+)["']/gm)) {
    if (kind) continue;
    if (/^(node:|pg$|sharp$|server-only$|better-auth\/crypto|nodemailer|undici)/.test(spec)) problems.push(`${name}: Client-Code importiert ${spec}`);
    const file = target(spec);
    if (file && /^import ["']server-only["']/m.test(readFile(file))) problems.push(`${name}: Client-Code importiert das Servermodul ${spec}`);
  }
  for (const [, variable] of text.matchAll(/process\.env\.(\w+)/g)) if (!variable.startsWith("NEXT_PUBLIC_") && variable !== "NODE_ENV") problems.push(`${name}: Client-Code liest ${variable}`);
  return problems;
}

/** Colours come from the tokens in app/globals.css. Tailwind knows no other colours here, so a palette class would silently do nothing. */
const PALETTE = /\b(?:bg|text|border|ring|fill|stroke|outline|from|to|via|decoration|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?\b/;
/** Places that may name a colour themselves, with the reason. */
const OWN_COLOURS = {
  "app/layout.tsx": "theme-color of the browser bar, same value as --background",
  "components/style-profile/inspiration-draft.ts": "canvas drawing of the picture sheet, never shown as interface",
};
export function checkDesign(name, text) {
  if (!/^(app|components)\/.*\.tsx?$/.test(name)) return [];
  const problems = [];
  text.split("\n").forEach((line, i) => {
    const at = `${name}:${i + 1}`;
    if (PALETTE.test(line)) problems.push(`${at}: Farbklasse außerhalb der Design Tokens`);
    if (/\b(?:bg|text|border|ring|fill|stroke)-\[(?:#|rgb|hsl|oklch)/.test(line)) problems.push(`${at}: freie Farbe statt Design Token`);
    if (!(name in OWN_COLOURS) && /["'`](?:#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\()/.test(line)) problems.push(`${at}: Farbwert im Code, nimm einen Token aus app/globals.css`);
    if (/OUTFITNOISE\.svg/.test(line) && name !== "components/brand-logo.tsx" && name !== "app/globals.css") problems.push(`${at}: Das Logo kommt nur über BrandLogo`);
  });
  return problems;
}

/** LOGO.md: one picture file, one component, Exo 2 Black Italic. */
export function checkBrand(list, readFile = read) {
  const problems = [];
  const logos = list.filter((f) => /\.svg$/i.test(f) && !f.startsWith("docs/"));
  if (logos.join() !== "OUTFITNOISE.svg") problems.push(`Logo-Dateien: erwartet nur OUTFITNOISE.svg, gefunden ${logos.join(", ") || "keine"}`);
  if (!readFile("app/globals.css").includes("OUTFITNOISE.svg")) problems.push("app/globals.css: die Bildmarke kommt nicht aus OUTFITNOISE.svg");
  const layout = readFile("app/layout.tsx");
  if (!/Exo_2\(/.test(layout) || !/"900"/.test(layout) || !/italic/.test(layout)) problems.push("app/layout.tsx: Exo 2 Black Italic (900, italic) fehlt");
  if (!/<html[^>]*lang="de"/.test(layout)) problems.push('app/layout.tsx: <html lang="de"> fehlt');
  return problems;
}

/** The app has one language, German. Language files, once they exist, need the same keys and no empty values. */
export function checkLanguages(list, readFile = read) {
  const groups = new Map();
  for (const file of list.filter((f) => /(^|\/)(locales|messages|i18n)\/.+\.json$/.test(f))) {
    const dir = path.dirname(file);
    groups.set(dir, [...(groups.get(dir) ?? []), file]);
  }
  const problems = [];
  const flat = (value, prefix = "") => Object.entries(value).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]));
  for (const group of groups.values()) {
    const tables = group.map((f) => [f, new Map(flat(JSON.parse(readFile(f))))]);
    const keys = new Set(tables.flatMap(([, t]) => [...t.keys()]));
    for (const [file, table] of tables) for (const key of keys) {
      if (!table.has(key)) problems.push(`${file}: ${key} fehlt`);
      else if (typeof table.get(key) !== "string" || !table.get(key).trim()) problems.push(`${file}: ${key} ist leer`);
    }
  }
  return { problems, languageFiles: groups.size };
}

if (isMain(import.meta.url)) {
  const list = files();
  const problems = [];
  for (const name of list.filter((f) => /\.(tsx?|css)$/.test(f))) {
    const text = read(name);
    problems.push(...checkClientBorder(name, text), ...checkDesign(name, text));
  }
  const languages = checkLanguages(list);
  problems.push(...checkBrand(list), ...languages.problems);
  finish(problems, `Client-Grenzen, Design Tokens und Logo geprüft. ${languages.languageFiles ? `${languages.languageFiles} Sprachordner geprüft.` : "Sprachdateien: keine, die App ist nur deutsch."}`);
}
