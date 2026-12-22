// Is the repository itself in order? Files, manifests, test hygiene, published migrations, pull request title.
//   node ci/check-repo.mjs
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { parseDocument } from "yaml";
import { checkExceptions } from "./exceptions.mjs";
import { finish, git, isMain, json, mergeBase } from "./util.mjs";

const BINARY = /\.(png|jpe?g|webp|webm|ico|woff2?)$/i;
const ARTEFACT = /(^|\/)(node_modules|\.next|dist|coverage|test-results|playwright-report|\.data)\/|(^|\/)\.env(\.(?!example$)|$)|\.(log|pem|key|p12|tsbuildinfo|tar|dump)$|(^|\/)(package-lock\.json|yarn\.lock|npm-debug.*)$/;
const TITLE = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([\w ./-]+\))?!?: \S.{2,}$/;

/** Problems in one text file. Markdown belongs to people: two spaces at the end of a line mean something there. */
export function checkText(name, text) {
  const problems = [];
  if (/^(<{7}|>{7}|\|{7}) /m.test(text)) problems.push(`${name}: Konfliktmarker`);
  if (/\.(ya?ml|json)$/.test(name) && name !== "pnpm-lock.yaml") for (const e of parseDocument(text, { uniqueKeys: true }).errors) problems.push(`${name}:${e.linePos?.[0].line}: ${e.code}`);
  if (name.endsWith(".json")) try { JSON.parse(text); } catch { problems.push(`${name}: kein gültiges JSON`); }
  if (/\.md$|^OUTFITNOISE\.svg$|-lock\.yaml$/.test(name)) return problems;
  if (text.includes("\r")) problems.push(`${name}: Zeilenenden mit CR`);
  const line = text.split("\n").findIndex((l) => /[ \t]$/.test(l));
  if (line >= 0) problems.push(`${name}:${line + 1}: Leerzeichen am Zeilenende`);
  if (text && !text.endsWith("\n")) problems.push(`${name}: Zeilenumbruch am Dateiende fehlt`);
  return problems;
}

/** A test that is switched off, runs alone or waits a fixed time hides failures. */
export function checkTest(name, text) {
  return text.split("\n").flatMap((line, i) => {
    if (/\b(test|it|describe)(\.\w+)*\.(only|skip|fixme|todo|fails)\b/.test(line)) return [`${name}:${i + 1}: Test ist ausgeschaltet oder läuft allein`];
    if (/waitForTimeout\(/.test(line)) return [`${name}:${i + 1}: feste Wartezeit`];
    return [];
  });
}

export const checksum = (text) => createHash("sha256").update(text.replaceAll("\r\n", "\n")).digest("hex");

/** Published migrations never change: an existing installation has already applied them. */
export function checkMigrations(files, locked, lockedBefore = {}) {
  const problems = [];
  for (const [name, sum] of Object.entries({ ...locked, ...lockedBefore })) {
    if (!(name in files)) problems.push(`db/migrations/${name}: veröffentlichte Migration fehlt`);
    else if (checksum(files[name]) !== sum) problems.push(`db/migrations/${name}: veröffentlichte Migration wurde geändert`);
  }
  for (const name of Object.keys(lockedBefore)) if (!(name in locked)) problems.push(`ci/migrations.json: ${name} wurde entfernt`);
  const last = Object.keys(lockedBefore).sort().at(-1) ?? "";
  for (const name of Object.keys(files)) {
    if (!(name in locked)) problems.push(`ci/migrations.json: ${name} fehlt, Prüfsumme mit node ci/check-repo.mjs --migrations eintragen`);
    if (!(name in lockedBefore) && name < last) problems.push(`db/migrations/${name}: neue Migration steht vor einer veröffentlichten`);
  }
  return problems;
}

export const checkTitle = (title) => (TITLE.test(title) ? [] : ["Der Titel des Pull Requests braucht die Form „fix: kurze Beschreibung“ (Conventional Commits)"]);

/** Versions that are written in more than one place. */
function checkVersions() {
  const problems = [];
  const pkg = json("package.json");
  const docker = readFileSync("Dockerfile", "utf8");
  const pnpm = pkg.packageManager?.match(/^pnpm@([\d.]+)$/)?.[1];
  if (!pnpm || !docker.includes(`pnpm@${pnpm}`)) problems.push("pnpm hat in package.json und Dockerfile verschiedene Versionen");
  const base = docker.match(/^FROM (node:(\d+)-alpine@sha256:[0-9a-f]{64}) AS base$/m);
  if (!base) problems.push("Dockerfile: das Basis-Image braucht einen Digest");
  else if (!readFileSync("ci/harness.Dockerfile", "utf8").includes(`FROM ${base[1]}\n`)) problems.push("ci/harness.Dockerfile nutzt ein anderes Basis-Image als das Dockerfile");
  if (base && readFileSync(".node-version", "utf8").trim() !== base[2]) problems.push(".node-version und Dockerfile nutzen verschiedene Node-Versionen");
  const playwright = json("ci/tools.json").playwright.match(/:v([\d.]+)-/)?.[1];
  if (pkg.devDependencies["@playwright/test"] !== playwright) problems.push("ci/tools.json: Browser-Image und @playwright/test haben verschiedene Versionen");
  if (!existsSync("pnpm-lock.yaml")) problems.push("pnpm-lock.yaml fehlt");
  return problems;
}

const migrations = () => Object.fromEntries(readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort().map((f) => [f, readFileSync(`db/migrations/${f}`, "utf8")]));

if (isMain(import.meta.url)) {
  if (process.argv.includes("--migrations")) {
    console.log(JSON.stringify(Object.fromEntries(Object.entries(migrations()).map(([name, text]) => [name, checksum(text)])), null, 2));
  } else {
    const names = git("ls-files", "-co", "--exclude-standard").split("\n").filter((name) => existsSync(name));
    const problems = [];
    for (const name of names) {
      if (ARTEFACT.test(name)) problems.push(`${name}: gehört nicht ins Repository`);
      if (statSync(name).size > 5_000_000) problems.push(`${name}: größer als 5 MB`);
      if (BINARY.test(name)) continue;
      const text = readFileSync(name, "utf8");
      problems.push(...checkText(name, text));
      if (/^tests\/.*\.m?ts$/.test(name) && !name.startsWith("tests/ci/")) problems.push(...checkTest(name, text));
    }
    let before = {};
    try { before = JSON.parse(git("show", `${mergeBase()}:ci/migrations.json`)); } catch { console.log("Hinweis: Der Vergleichsstand hat noch keine ci/migrations.json."); }
    problems.push(...checkMigrations(migrations(), json("ci/migrations.json"), before), ...checkVersions(), ...checkExceptions(json("ci/exceptions.json")));
    if (process.env.PR_TITLE) problems.push(...checkTitle(process.env.PR_TITLE));
    finish(problems, `${names.length} Dateien geprüft, keine Auffälligkeiten.`);
  }
}
