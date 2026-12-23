// Accepted findings live in ci/exceptions.json, each one narrow and with an end date. An expired or vague entry blocks the pipeline.
//   { "tool": "dependencies", "id": "GHSA-…", "component": "package or file", "reason": "…", "owner": "GitHub account", "ticket": "https://…", "expires": "2027-01-31" }
import { json } from "./util.mjs";

const FIELDS = ["tool", "id", "component", "reason", "owner", "ticket", "expires"];
const TOOLS = ["secrets", "sast", "dependencies", "licences", "image"];
const MAX_DAYS = 366;

export function checkExceptions(list, now = new Date()) {
  if (!Array.isArray(list)) return ["ci/exceptions.json: expected a list"];
  return list.flatMap((entry, i) => {
    const where = `ci/exceptions.json, Eintrag ${i + 1}`;
    const problems = FIELDS.filter((f) => typeof entry[f] !== "string" || !entry[f].trim()).map((f) => `${where}: ${f} is missing`);
    if (problems.length) return problems;
    if (!TOOLS.includes(entry.tool)) problems.push(`${where}: tool is unknown`);
    if (/[*?]/.test(entry.id + entry.component) || /^(all|any|high|critical)$/i.test(entry.id)) problems.push(`${where}: an exception covers exactly one rule and one place`);
    if (entry.reason.trim().length < 20) problems.push(`${where}: reason is too short`);
    const end = new Date(`${entry.expires}T23:59:59Z`);
    if (!/^\d{4}-\d\d-\d\d$/.test(entry.expires) || Number.isNaN(end.getTime())) problems.push(`${where}: expires is not a date`);
    else if (end < now) problems.push(`${where}: ${entry.id} expired on ${entry.expires}`);
    else if (end.getTime() - now.getTime() > MAX_DAYS * 86_400_000) problems.push(`${where}: expires is more than one year ahead`);
    return problems;
  });
}

/** Splits findings into open and accepted ones. Each finding is { id, component, text }. */
export function split(tool, findings, list = json("ci/exceptions.json")) {
  const problems = checkExceptions(list);
  if (problems.length) throw new Error(problems.join("\n"));
  const accepted = (f) => list.some((e) => e.tool === tool && e.id === f.id && e.component === f.component);
  return { open: findings.filter((f) => !accepted(f)), accepted: findings.filter(accepted) };
}
