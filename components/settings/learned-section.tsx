"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setPreferenceAction } from "@/app/actions/settings";
import { Button } from "@/components/ui";

export type Learned = { key: string; weight: number; evidence: number; muted: boolean };
const AXIS: Record<string, [string, string]> = {
  contrast: ["Du magst es ruhiger", "Du magst mehr Kontrast"], formality: ["Du magst es legerer", "Du magst es schicker"], warmth: ["Dir ist schnell warm", "Dir ist schnell kalt"],
};
export function describePreference({ key, weight }: Pick<Learned, "key" | "weight">): string {
  if (key.startsWith("color:")) return `${key.slice(6, 7).toLocaleUpperCase("de")}${key.slice(7)} kommt gut an`;
  return AXIS[key]?.[weight < 0 ? 0 : 1] ?? key;
}

export function LearnedSection({ learned }: { learned: Learned[] }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const change = (key: string, what: "mute" | "unmute" | "delete") => start(async () => { await setPreferenceAction(key, what).catch(() => {}); router.refresh(); });
  return (
    <section aria-labelledby="gelernt">
      <h2 id="gelernt">Was OUTFITNOISE über dich gelernt hat</h2>
      {learned.length === 0 ? <p className="mt-2 text-muted">Noch nichts. Gelernt wird nur, wenn du bei einem Look einen Grund angibst. „Heute nicht“ zählt nur für den Tag.</p> : (
        <ul className="mt-2 divide-y divide-line">
          {learned.map((l) => (
            <li key={l.key} className="flex flex-wrap items-center gap-x-2 py-2">
              <p className="min-w-0 flex-1 basis-48"><span className={l.muted ? "text-muted line-through" : ""}>{describePreference(l)}</span><span className="block text-small text-muted">{l.evidence === 1 ? "Einmal gesagt" : `${l.evidence}-mal gesagt`}{l.muted ? ", zählt gerade nicht" : ""}</span></p>
              <Button size="small" disabled={busy} onClick={() => change(l.key, l.muted ? "unmute" : "mute")}>{l.muted ? "Wieder beachten" : "Stimmt nicht"}</Button>
              <Button size="small" look="plain" disabled={busy} onClick={() => change(l.key, "delete")}>Löschen</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
