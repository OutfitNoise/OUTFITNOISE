import "server-only";
import { isNewer, readVersion } from "@/lib/domain/version";
import { env } from "@/lib/env";

const REPOSITORY = "OutfitNoise/OUTFITNOISE";
const KEEP_MS = 12 * 60 * 60 * 1000;
/** After a failure the next look may come sooner, but not with every visit. */
const RETRY_MS = 15 * 60 * 1000;
const PATIENCE_MS = 4_000;

export type Updates = { state: "off" | "failed" | "current" } | { state: "newer"; version: string; url: string };

let known: { until: number; latest: Promise<string | null> } | null = null;

/** GitHub sees the address of this server and nothing else: not who asks, and not which version is installed. */
async function ask(): Promise<string | null> {
  try {
    const answer = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, {
      signal: AbortSignal.timeout(PATIENCE_MS), redirect: "error", cache: "no-store", headers: { accept: "application/vnd.github+json", "user-agent": "OUTFITNOISE update check" },
    });
    if (!answer.ok) throw new Error(`status ${answer.status}`);
    const latest = readVersion(((await answer.json()) as { tag_name?: unknown }).tag_name);
    if (!latest) throw new Error("no version in the answer");
    return latest;
  } catch (error) {
    console.error("update check failed", { reason: (error as Error).message });
    return null;
  }
}

/** Whether GitHub has a newer stable version than `installed`. One answer serves everybody for half a day. */
export async function checkForUpdates(installed: string): Promise<Updates> {
  if (!env().updateCheck) return { state: "off" };
  if (!known || known.until < Date.now()) {
    const mine = known = { until: Date.now() + KEEP_MS, latest: ask() };
    void mine.latest.then((latest) => { if (!latest) mine.until = Date.now() + RETRY_MS; });
  }
  const latest = await known.latest;
  if (!latest) return { state: "failed" };
  return isNewer(latest, installed) ? { state: "newer", version: latest, url: `https://github.com/${REPOSITORY}/releases/tag/v${latest}` } : { state: "current" };
}
