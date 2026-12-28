import { ArrowUpRight } from "lucide-react";
import { Suspense } from "react";
import { DiscordCard } from "@/components/settings/discord-card";
import { getT } from "@/i18n/server";
import { readVersion } from "@/lib/domain/version";
import { env } from "@/lib/env";
import { checkForUpdates } from "@/lib/server/updates";

async function UpdateNote({ installed }: { installed: string }) {
  const [t, updates] = await Promise.all([getT(), checkForUpdates(installed)]);
  if (updates.state !== "newer") return <p className="text-small text-muted">{t(`settings.about.${updates.state}`)}</p>;
  return (
    <div className="mt-3 border-l-2 border-primary pl-4">
      <p className="font-medium">{t("settings.about.newer", { version: updates.version })}</p>
      <p className="text-small text-muted">{t("settings.about.how")}</p>
      <a href={updates.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 link">{t("settings.about.notes", { version: updates.version })}<ArrowUpRight aria-hidden className="size-4 shrink-0" /></a>
    </div>
  );
}

/** Everybody sees the installed version. Only the person who runs the server can update it, so only they hear about a newer one. */
export async function AboutSection({ operator }: { operator: boolean }) {
  const t = await getT();
  const installed = readVersion(env().version);
  return (
    <section id="version" aria-labelledby="version-titel">
      <h2 id="version-titel">{t("settings.about.title")}</h2>
      <p className="mt-1">{installed ? t("settings.about.installed", { version: installed }) : t("settings.about.unknown")}</p>
      {operator && installed && (
        <Suspense fallback={<p className="text-small text-muted">{t("settings.about.checking")}</p>}><UpdateNote installed={installed} /></Suspense>
      )}
      <DiscordCard />
    </section>
  );
}
