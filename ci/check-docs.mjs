// Documents: links that lead somewhere, English everywhere, and two READMEs that say the same. See docs/INTERNATIONALIZATION.md.
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { files, finish, isMain } from "./util.mjs";

const SWITCHER = { "README.md": "🌐 **English** | [Deutsch](./README.de.md)", "README.de.md": "🌐 [English](./README.md) | **Deutsch**" };
const GERMAN = /\b(und|oder|nicht|der|die|das|ist|wird|werden|mit|für|kein|keine|auf|von|den|dem|wenn|nur|auch|sich|eine|einen)\b/gi;

/** Code blocks and inline code hold commands and names, no prose and no links. */
const prose = (text) => text.replace(/^(```|~~~)[\s\S]*?^\1\s*$/gm, "").replace(/`[^`\n]*`/g, "");
const headings = (text) => [...text.replace(/^(```|~~~)[\s\S]*?^\1\s*$/gm, "").matchAll(/^(#{1,6})\s+(.+?)\s*$/gm)].map((m) => ({ level: m[1].length, title: m[2] }));
/** The anchor that GitHub makes from a heading. */
export function anchors(text) {
  const seen = new Map();
  return headings(text).map(({ title }) => {
    const slug = title.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").toLowerCase().replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, "").replaceAll(" ", "-");
    const n = seen.get(slug) ?? 0;
    seen.set(slug, n + 1);
    return n ? `${slug}-${n}` : slug;
  });
}

export function checkLinks(name, text, read = (f) => readFileSync(f, "utf8"), exists = existsSync) {
  const problems = [];
  for (const [, link] of prose(text).matchAll(/\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    if (/^[a-z][\w+.-]*:/i.test(link)) continue;
    const [file, anchor] = decodeURIComponent(link).split("#");
    const target = file ? path.posix.normalize(path.posix.join(path.posix.dirname(name), file)) : name;
    if (!exists(target)) problems.push(`${name}: the link ${link} leads nowhere`);
    else if (anchor && target.endsWith(".md") && !anchors(target === name ? text : read(target)).includes(anchor)) problems.push(`${name}: ${target} has no section #${anchor}`);
  }
  return problems;
}

/** English is the language of the documents. Quoted interface texts are fine, whole German sentences are not. */
export function checkEnglish(name, text) {
  return prose(text).split(/\n\s*\n/).flatMap((block) => {
    const words = block.match(/\p{L}+/gu) ?? [], german = block.match(GERMAN) ?? [];
    // "die" and "den" are English words as well, so one or two hits prove nothing.
    return german.length >= 3 && german.length / words.length > 0.08 ? [`${name}: German text: "${block.trim().replace(/\s+/g, " ").slice(0, 70)}"`] : [];
  });
}

const blocks = (text) => [...text.matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map((m) => m[2].split("\n").map((l) => l.replace(/\s*#.*$/, "").trimEnd()).filter(Boolean).join("\n"));
/** A German README that lacks a section, a command or a link of the English one is out of date. */
export function compareReadmes(english, german) {
  const problems = [];
  for (const [name, text] of [["README.md", english], ["README.de.md", german]]) if (!text.split("\n").slice(0, 12).includes(SWITCHER[name])) problems.push(`${name}: the language switcher is missing at the top: ${SWITCHER[name]}`);
  const [a, b] = [headings(english), headings(german)];
  if (a.map((h) => h.level).join() !== b.map((h) => h.level).join()) {
    const i = a.findIndex((h, n) => h.level !== b[n]?.level);
    problems.push(`README.de.md: other sections than README.md, from "${(a[i] ?? b[a.length]).title}" on`);
  }
  const [codeA, codeB] = [blocks(english), blocks(german)];
  if (codeA.length !== codeB.length) problems.push(`README.de.md: ${codeB.length} code blocks, README.md has ${codeA.length}`);
  else codeA.forEach((code, i) => { if (code !== codeB[i]) problems.push(`README.de.md: code block ${i + 1} differs from README.md: "${code.split("\n")[0]}"`); });
  // Each README shows the pictures of its own language.
  const links = (text) => new Set([...prose(text).matchAll(/\]\(([^)#\s]+)/g)].map((m) => m[1].replace(/(__screenshots__\/[\w-]+?)-en\//, "$1/")).filter((l) => !/README/.test(l)));
  const [linksA, linksB] = [links(english), links(german)];
  for (const link of linksA) if (!linksB.has(link)) problems.push(`README.de.md: the link ${link} of README.md is missing`);
  for (const link of linksB) if (!linksA.has(link)) problems.push(`README.md: the link ${link} of README.de.md is missing`);
  return problems;
}

if (isMain(import.meta.url)) {
  const list = files().filter((f) => f.endsWith(".md") && statSync(f).isFile());
  const problems = list.flatMap((name) => {
    const text = readFileSync(name, "utf8");
    return [...checkLinks(name, text), ...(name === "README.de.md" ? [] : checkEnglish(name, text))];
  });
  problems.push(...compareReadmes(readFileSync("README.md", "utf8"), existsSync("README.de.md") ? readFileSync("README.de.md", "utf8") : ""));
  finish(problems, `${list.length} documents checked, both READMEs match.`);
}
