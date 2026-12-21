import type { Metadata } from "next";
import { Bookmark, CalendarCheck, Fingerprint, KeyRound, ScanLine, Star } from "lucide-react";
import Link from "next/link";
import { ActionRow } from "@/components/action-row";
import { Chat } from "@/components/noise/chat";
import { buttonStyle } from "@/components/style";
import { readAiSettings } from "@/lib/ai/credentials";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { garmentLabel } from "@/lib/domain/explain";
import { chatView, ratingState, stateView } from "@/lib/server/chat";
import { loadDayContext } from "@/lib/server/day-context";

export const metadata: Metadata = { title: "Noise AI" };
const isId = (value: string) => /^[0-9a-f-]{36}$/i.test(value);

export default async function Noise({ searchParams }: { searchParams: Promise<{ beurteilung?: string; teile?: string }> }) {
  const { id } = await requirePageUser();
  const { beurteilung = "", teile = "" } = await searchParams;
  const { ai, talk } = await runAsUser(id, async (tx) => {
    const ai = await readAiSettings(tx, id);
    if (!ai?.textModel) return { ai, talk: null };
    const { wardrobe, weather } = await loadDayContext(tx, id, "today");
    const view = await chatView(tx, wardrobe);
    const rated = isId(beurteilung) ? await ratingState(tx, beurteilung) : undefined;
    const chosen = teile.split(",").filter(isId).slice(0, 12);
    const start = rated ?? (chosen.length ? { current: chosen, keep: [], ratingId: null } : undefined);
    const example = wardrobe.find((g) => g.availability === "available" && !g.neverWear);
    return {
      ai,
      talk: {
        view: start ? { ...view, state: stateView(start, wardrobe) } : view,
        followUps: rated ? ["Wie setze ich das mit meinen Teilen um?", "Was ist die wichtigste Änderung?"] : start ? ["Was macht diesen Look besser?", "Etwas mutiger"] : [],
        suggestions: wardrobe.length === 0 ? ["Welche Teile sollte ich zuerst eintragen?"]
          : ["Was soll ich heute anziehen?", ...(weather ? ["Was passt zum aktuellen Wetter?"] : []), ...(example ? [`Kombiniere: ${garmentLabel(example)}`] : []), "Was fehlt in meinem Closet?"],
      },
    };
  });
  const host = ai && new URL(ai.baseUrl).host;
  const intro = (
    <>
      <p className="meta text-muted">{ai?.visionModel || ai?.textModel ? `Verbunden mit ${host}` : "Nicht eingerichtet"}</p>
      <h1 className="mt-1 text-hero">Noise AI</h1>
      <p className="mt-3 max-w-prose text-secondary">Kennt deinen Closet und deinen Stil. Frag nach einem Look, tausch einzelne Teile oder sprich über ein Outfit.</p>
      {talk && <p className="mt-3 max-w-prose text-small text-muted">Deine Nachricht geht mit Stilprofil, Memory, Wetter und den Angaben zu deinen Teilen an <strong className="font-medium text-ink">{host}</strong>. Fotos sind nicht dabei.</p>}
      {ai && !ai.textModel && <p className="mt-3 max-w-prose text-secondary">Für das Gespräch fehlt noch ein Text-Modell. <Link href="/einstellungen#ki" className="link">Modell wählen</Link></p>}
      {ai?.visionModel || ai?.textModel ? (
        <div className="mb-8 mt-8 border-t border-line">
          {ai.visionModel && <ActionRow href="/outfits/kritik" Icon={Star} title="Outfit beurteilen" text="Was funktioniert und welche eine Änderung am meisten bringt" />}
          {ai.visionModel && <ActionRow href="/schrank?neu=outfit" Icon={ScanLine} title="Alle Teile aus einem Outfit-Foto" text="Ein Foto, mehrere neue Einträge im Closet" />}
          <ActionRow href="/" Icon={CalendarCheck} title="Look für heute" text={ai.rerankEnabled && ai.textModel ? "Mit einer zusätzlichen Idee der KI" : "Nach deinen Regeln, ohne KI"} />
          <ActionRow href="/stil" Icon={Fingerprint} title="Style DNA" text="Dein Stilprofil ansehen und ändern" />
          <ActionRow href="/einstellungen/memory" Icon={Bookmark} title="Noise AI Memory" text="Was Noise AI sich merkt und was es gelernt hat" />
          <ActionRow href="/einstellungen#ki" Icon={KeyRound} title="KI-Anbieter" text="Zugang und Modelle" />
        </div>
      ) : (
        <div className="mt-8 border-y border-line py-6">
          <h2>Noch kein Anbieter</h2>
          <p className="mt-2 max-w-prose text-secondary">Für das Gespräch, die Outfit-Kritik und Outfit-Fotos brauchst du einen KI-Anbieter. Deinen Look für heute gibt es auch ohne.</p>
          <Link href="/einstellungen#ki" className={buttonStyle({ look: "primary", size: "tall", className: "mt-5" })}>KI-Anbieter einrichten</Link>
        </div>
      )}
    </>
  );
  if (!talk) return <div className="page max-w-3xl">{intro}</div>;
  return (
    // The composer sticks above the navigation, so the page itself ends there.
    <div className="page flex min-h-[calc(100dvh-3.5rem)] max-w-3xl flex-col max-lg:pb-[calc(var(--dock)+env(safe-area-inset-bottom))] lg:min-h-dvh lg:pb-0">
      <Chat key={beurteilung + teile} initial={talk.view} suggestions={talk.suggestions} followUps={talk.followUps} canSee={!!ai?.visionModel}>{intro}</Chat>
    </div>
  );
}
