// Rules that ESLint and TypeScript do not know: client-server borders, design tokens, logo. Languages: check-i18n.mjs.
//   node ci/check-code.mjs
import { existsSync, readFileSync } from "node:fs";
import { files, finish, isMain } from "./util.mjs";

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
    if (/^(node:|pg$|sharp$|server-only$|better-auth\/crypto|nodemailer|undici)/.test(spec)) problems.push(`${name}: client code imports ${spec}`);
    const file = target(spec);
    if (file && /^import ["']server-only["']/m.test(readFile(file))) problems.push(`${name}: client code imports the server module ${spec}`);
  }
  for (const [, variable] of text.matchAll(/process\.env\.(\w+)/g)) if (!variable.startsWith("NEXT_PUBLIC_") && variable !== "NODE_ENV") problems.push(`${name}: client code reads ${variable}`);
  return problems;
}

/** Colours come from the tokens in app/globals.css. Tailwind knows no other colours here, so a palette class would silently do nothing. */
const PALETTE = /\b(?:bg|text|border|ring|fill|stroke|outline|from|to|via|decoration|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?\b/;
/** Corners, shadows and fonts belong to the theme as well: these are the names of Tailwind, not ours. */
const STOCK_SHAPE = /(?<![\w-])(?:rounded(?:-[trblse]{1,2})?-(?:none|xs|sm|md|lg|xl|[2-4]xl|full|\[(?!min\(var\())|shadow-(?:2xs|xs|sm|md|xl|2xl|inner|\[)|font-(?:sans|serif|mono|\[)|uppercase\b)/;
/** A component that asks for the name of the theme will be wrong with the next theme. "noise" alone is also the name of a page. */
const THEME_NAME = /["'`](?:blush|vogue|pure|earth|chrome)["'`]|\btheme\w*(?:\.\w+)*\s*[!=]==?\s*["'`]|data-theme=["']|(?<![\w-])dark:(?=[\w[-])/;
/** Places that may name a colour themselves, with the reason. */
const OWN_COLOURS = {
  "app/layout.tsx": "theme-color of the browser bar, same value as --background",
  "app/manifest.webmanifest/route.ts": "colors of the installed app, same value as --background",
  "components/style-profile/inspiration-draft.ts": "canvas drawing of the picture sheet, never shown as interface",
};
export function checkDesign(name, text) {
  if (!/^(app|components)\/.*\.tsx?$/.test(name)) return [];
  const problems = [];
  text.split("\n").forEach((line, i) => {
    const at = `${name}:${i + 1}`;
    if (PALETTE.test(line)) problems.push(`${at}: color class outside the design tokens`);
    if (/\b(?:bg|text|border|ring|fill|stroke)-\[(?:#|rgb|hsl|oklch)/.test(line)) problems.push(`${at}: free color instead of a design token`);
    if (!(name in OWN_COLOURS) && /["'`](?:#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\()/.test(line)) problems.push(`${at}: color value in the code, use a token from app/globals.css`);
    if (STOCK_SHAPE.test(line)) problems.push(`${at}: corner, shadow, font or capitals outside the design tokens, see docs/design/themes.md`);
    if (THEME_NAME.test(line)) problems.push(`${at}: the component depends on a theme or a mode, add a token instead, see docs/design/themes.md`);
    if (/OUTFITNOISE\.svg/.test(line) && name !== "components/brand-logo.tsx" && name !== "app/globals.css") problems.push(`${at}: the logo comes from BrandLogo only`);
  });
  return problems;
}

/** docs/design/logo.md: one picture file, one component, Exo 2 Black Italic. */
export function checkBrand(list, readFile = read) {
  const problems = [];
  const logos = list.filter((f) => /\.svg$/i.test(f) && !f.startsWith("docs/"));
  if (logos.join() !== "OUTFITNOISE.svg") problems.push(`Logo files: expected only OUTFITNOISE.svg, found ${logos.join(", ") || "none"}`);
  if (!readFile("app/globals.css").includes("OUTFITNOISE.svg")) problems.push("app/globals.css: the symbol does not come from OUTFITNOISE.svg");
  const layout = readFile("app/layout.tsx");
  const face = readFile("themes/fonts.css").match(/@font-face\s*{[^}]*font-family:\s*"Exo 2";[^}]*}/)?.[0] ?? "";
  if (!/font-style:\s*italic/.test(face) || !/font-weight:\s*900/.test(face)) problems.push("themes/fonts.css: Exo 2 Black Italic (900, italic) is missing");
  if (!/<html[^>]*lang=\{/.test(layout)) problems.push("app/layout.tsx: <html lang> must follow the language of the page");
  return problems;
}

if (isMain(import.meta.url)) {
  const list = files();
  const problems = [];
  for (const name of list.filter((f) => /\.(tsx?|css)$/.test(f))) {
    const text = read(name);
    problems.push(...checkClientBorder(name, text), ...checkDesign(name, text));
  }
  problems.push(...checkBrand(list));
  finish(problems, "Client boundaries, design tokens and logo checked.");
}
