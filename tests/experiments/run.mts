// pnpm test:compare  -> docs/development/evidence/selection.json
import { writeFileSync } from "node:fs";
import { compareOn, swappedProfiles } from "./selection";
const round = (_: string, v: unknown) => (typeof v === "number" ? Math.round(v * 100) / 100 : v);
const report = { data: "synthetic", swappedProfiles: swappedProfiles(100), days: 100, "200 garments": compareOn(100, 200), "1000 garments": compareOn(100, 1000), "20 garments": compareOn(100, 20) };
writeFileSync("docs/development/evidence/selection.json", JSON.stringify(report, round, 2) + "\n");
console.log(JSON.stringify(report, round, 2));
