import type { Metadata } from "next";
import { Bookmark, CalendarCheck, Fingerprint, KeyRound, ScanLine, Star } from "lucide-react";
import Link from "next/link";
import { ActionRow } from "@/components/action-row";
import { buttonStyle } from "@/components/style";
import { readAiSettings } from "@/lib/ai/credentials";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";

export const metadata: Metadata = { title: "Noise AI" };
export default async function Noise() {
  const { id } = await requirePageUser();
  const ai = await runAsUser(id, (tx) => readAiSettings(tx, id));
  const host = ai && new URL(ai.baseUrl).host;
  return (
    <div className="page max-w-3xl">
      <p className="meta text-muted">{ai?.visionModel ? `Verbunden mit ${host}` : "Nicht eingerichtet"}</p>
      <h1 className="mt-1 text-hero">Noise AI</h1>
      <p className="mt-3 max-w-prose text-secondary">Schaut auf deine Fotos und kennt deinen Closet. Deine Fotos gehen nur an den Anbieter, den du selbst einträgst.</p>
      {ai?.visionModel ? (
        <div className="mt-8 border-t border-line">
          <ActionRow href="/outfits/kritik" Icon={Star} title="Outfit beurteilen" text="Was funktioniert und welche eine Änderung am meisten bringt" />
          <ActionRow href="/schrank?neu=outfit" Icon={ScanLine} title="Alle Teile aus einem Outfit-Foto" text="Ein Foto, mehrere neue Einträge im Closet" />
          <ActionRow href="/" Icon={CalendarCheck} title="Look für heute" text={ai.rerankEnabled && ai.textModel ? "Mit einer zusätzlichen Idee der KI" : "Nach deinen Regeln, ohne KI"} />
          <ActionRow href="/stil" Icon={Fingerprint} title="Style DNA" text="Dein Stilprofil ansehen und ändern" />
          <ActionRow href="/einstellungen/memory" Icon={Bookmark} title="Noise AI Memory" text="Was Noise AI sich merkt und was es gelernt hat" />
          <ActionRow href="/einstellungen#ki" Icon={KeyRound} title="KI-Anbieter" text="Zugang und Modelle" />
        </div>
      ) : (
        <div className="mt-8 border-y border-line py-6">
          <h2>Noch kein Anbieter</h2>
          <p className="mt-2 max-w-prose text-secondary">Für Outfit-Kritik und Outfit-Fotos brauchst du einen KI-Anbieter, der Bilder versteht. Deinen Look für heute gibt es auch ohne.</p>
          <Link href="/einstellungen#ki" className={buttonStyle({ look: "primary", size: "tall", className: "mt-5" })}>KI-Anbieter einrichten</Link>
        </div>
      )}
    </div>
  );
}
