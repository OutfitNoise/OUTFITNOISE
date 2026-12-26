// Languages: every message file complete and valid, no text for people outside of them. See docs/development/internationalization.md.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { parseDocument } from "yaml";
import { files, finish, isMain, json } from "./util.mjs";

// The parser that formats the messages in the app, so that both agree on what is valid.
const near = (start, name) => createRequire(createRequire(start).resolve(name));
const { parse } = near(createRequire(import.meta.url).resolve("use-intl/core"), "intl-messageformat")("@formatjs/icu-messageformat-parser");
const [ARGUMENT, NUMBER, DATE, TIME, SELECT, PLURAL, TAG] = [1, 2, 3, 4, 5, 6, 8];

export const flat = (value, prefix = "") => Object.entries(value).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]));

/** Name and kind of every placeholder. The branches of a plural may differ between languages, the names may not. */
function placeholders(nodes, found = new Set()) {
  for (const node of nodes) {
    if (node.type === ARGUMENT) found.add(node.value);
    if ([NUMBER, DATE, TIME].includes(node.type)) found.add(`${node.value} (format)`);
    if (node.type === TAG) { found.add(`<${node.value}>`); placeholders(node.children, found); }
    if (node.type === SELECT || node.type === PLURAL) {
      // A plural without its number is a bug, a language without a plural form is not.
      found.add(node.value);
      for (const option of Object.values(node.options)) placeholders(option.value, found);
    }
  }
  return found;
}

/** Compares each translation with English. `texts` maps a language to the content of its file. */
export function checkMessages(texts, languages) {
  const problems = [], notes = [];
  for (const language of languages) if (!(language in texts)) problems.push(`messages/${language}.json is missing, although i18n/config.ts lists the language`);
  for (const language of Object.keys(texts)) if (!languages.includes(language)) problems.push(`messages/${language}.json: i18n/config.ts does not list the language`);
  const tables = {};
  for (const [language, text] of Object.entries(texts)) {
    for (const error of parseDocument(text, { uniqueKeys: true }).errors) problems.push(`messages/${language}.json:${error.linePos?.[0].line}: ${error.code}`);
    try { tables[language] = new Map(flat(JSON.parse(text))); } catch { problems.push(`messages/${language}.json: not valid JSON`); }
  }
  const source = tables.en;
  if (!source) return { problems, notes, keys: [] };
  const names = new Map();
  for (const [language, table] of Object.entries(tables)) {
    const at = (key) => `messages/${language}.json: ${key}`;
    for (const key of source.keys()) if (!table.has(key)) problems.push(`${at(key)} is missing`);
    for (const [key, value] of table) {
      if (!source.has(key)) problems.push(`${at(key)} does not exist in English`);
      if (typeof value !== "string" || !value.trim()) { problems.push(`${at(key)} is empty`); continue; }
      let found;
      try { found = [...placeholders(parse(value))].sort().join(", "); } catch (error) { problems.push(`${at(key)} is no valid ICU message: ${error.message}`); continue; }
      if (language === "en") names.set(key, found);
      else if (source.has(key) && names.has(key) && names.get(key) !== found) problems.push(`${at(key)} has the placeholders [${found}], English has [${names.get(key)}]`);
      if (language !== "en" && value === source.get(key) && /[a-z]{4}/.test(value) && value.includes(" ")) notes.push(`${at(key)} is the same as in English`);
    }
  }
  return { problems, notes, keys: [...source.keys()] };
}

const READ_ALOUD = new Set(["alt", "title", "placeholder", "label", "description", "text", "heading", "hint", "caption", "summary", "aria-label", "aria-description", "aria-valuetext", "aria-roledescription"]);
const GERMAN = /[äöüßÄÖÜ]|\b(und|oder|nicht|wird|kein|keine|bitte|deine?r?|für|mit)\b/;
const WORDS = /\p{L}{2,}/u;
const BRAND = new Set(["OUTFITNOISE", "Noise AI", "Style DNA"]);
const SENTENCE = /^\p{Lu}(?:\p{Ll}[\p{L}’'-]*)?(,? \p{L}[\p{L}’'-]*)+[.!?…]?$/u;

/** Text for people in the code: what JSX shows, what attributes read aloud, German anywhere, and whole sentences. */
export function findTexts(name, text) {
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const report = (node, value) => found.push({ file: name, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, text: value.replace(/\s+/g, " ").trim() });
  // Errors and logs are for developers and stay English.
  const technical = (node) => {
    for (let up = node.parent; up; up = up.parent) {
      if (ts.isNewExpression(up) && /Error$/.test(up.expression.getText())) return true;
      if (ts.isCallExpression(up) && /^(console\.\w+|log)$/.test(up.expression.getText())) return true;
      if (ts.isImportDeclaration(up) || ts.isExportDeclaration(up) || ts.isLiteralTypeNode(up)) return true;
      if (ts.isJsxAttribute(up)) return up.name.getText() === "className";
      if (ts.isStatement(up)) return false;
    }
    return false;
  };
  const visit = (node) => {
    if (ts.isJsxText(node)) { if (WORDS.test(node.text) && !BRAND.has(node.text.trim())) report(node, node.text); }
    else if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      const value = node.text;
      // Up through {a ? "x" : "y"} and {a && "x"}, but not through {a === "x"}.
      let top = ts.isTemplateSpan(node.parent) ? node.parent.parent : ts.isTemplateExpression(node.parent) ? node.parent : node;
      while (ts.isParenthesizedExpression(top.parent) || (ts.isConditionalExpression(top.parent) && top.parent.condition !== top) || (ts.isBinaryExpression(top.parent) && /^(&&|\|\||\?\?)$/.test(top.parent.operatorToken.getText()))) top = top.parent;
      const holder = ts.isJsxExpression(top.parent) ? top.parent.parent : top.parent;
      const shown = ts.isJsxExpression(top.parent) && !ts.isJsxAttribute(holder);
      const aloud = (ts.isJsxAttribute(holder) || ts.isPropertyAssignment(holder)) && READ_ALOUD.has(holder.name.getText().replace(/["']/g, ""));
      if (WORDS.test(value) && !BRAND.has(value) && holder.name !== node && !technical(node) && (shown || GERMAN.test(value) || SENTENCE.test(value.trim()) || (aloud && !/^[\w-]+(\.[\w-]+)+$/.test(value)))) report(node, value);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Keys that no string in the code names, neither whole nor as the pattern of a template such as `day.${id}`. */
export function unusedKeys(keys, texts) {
  const whole = new Set(), patterns = new Set();
  for (const text of texts) {
    for (const [, literal] of text.matchAll(/["'`]([\w.–+-]+)["'`]/g)) whole.add(literal);
    for (const [, template] of text.matchAll(/`((?:[\w.–+-]|\$\{(?:[^{}]|\{[^{}]*\})*\})+)`/g)) if (template.includes("${") && /^[\w.]+\./.test(template)) patterns.add(template);
  }
  const tests = [...patterns].map((p) => new RegExp(`^${p.split(/\$\{(?:[^{}]|\{[^{}]*\})*\}/).map((s) => s.replace(/[.+]/g, "\\$&")).join(".+")}$`));
  return keys.filter((key) => !whole.has(key) && !tests.some((t) => t.test(key)));
}

/** Documented places where a fixed text is right: {file, text, reason}. One that matches nothing any more has to go. */
export function applyExceptions(found, exceptions) {
  const used = new Set(), problems = [];
  // "*" stands for a whole file that holds no interface, such as the prompts.
  const covers = (e, f) => e.file === f.file && (e.text === f.text || e.text === "*");
  for (const f of found) {
    const e = exceptions.find((e) => covers(e, f));
    if (e) used.add(e); else problems.push(`${f.file}:${f.line}: text outside the message files: "${f.text.slice(0, 80)}"`);
  }
  for (const e of exceptions) {
    if (typeof e.reason !== "string" || e.reason.trim().length < 15) problems.push(`ci/i18n-exceptions.json: "${e.text}" needs a reason`);
    if (!used.has(e)) problems.push(`ci/i18n-exceptions.json: "${e.text}" in ${e.file} is no longer needed`);
  }
  return problems;
}

if (isMain(import.meta.url)) {
  const list = files();
  const read = (file) => readFileSync(file, "utf8");
  // One file per language, named after it.
  const languages = [...read("i18n/config.ts").matchAll(/^ {2}(?:"([\w-]+)"|(\w+)): \{ name:/gm)].map((m) => m[1] ?? m[2]);
  const texts = Object.fromEntries(list.filter((f) => /^messages\/.+\.json$/.test(f)).map((f) => [f.slice("messages/".length, -".json".length), read(f)]));
  const { problems, notes, keys } = checkMessages(texts, languages);
  const code = list.filter((f) => /^(app|components|lib|i18n|sw)\/.*\.tsx?$|^proxy\.ts$/.test(f)).map((f) => [f, read(f)]);
  problems.push(...applyExceptions(code.flatMap(([name, text]) => findTexts(name, text)), json("ci/i18n-exceptions.json")));
  for (const key of unusedKeys(keys, code.map(([, text]) => text))) notes.push(`${key} is not used`);
  for (const note of notes) console.log(`Note: ${note}`);
  finish(problems, `${languages.length} languages with ${keys.length} messages each, ${code.length} source files without a fixed text.`);
}
