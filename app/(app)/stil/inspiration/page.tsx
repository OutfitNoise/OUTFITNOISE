import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonStyle } from "@/components/style";
import { Inspiration } from "@/components/style-profile/inspiration";
import { readAiSettings } from "@/lib/ai/credentials";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";

export const metadata: Metadata = { title: "Aus Bildern ableiten" };
export default async function InspirationPage() {
  const { id } = await requirePageUser();
  const ai = await runAsUser(id, (tx) => readAiSettings(tx, id));
  return (
    <div className="page max-w-2xl">
      <PageHeader title="Aus Bildern ableiten" back="/stil" backLabel="Style DNA" />
      <p className="mt-3 max-w-prose text-secondary">Zeig bis zu sechs Lieblingsoutfits, Inspirationsbilder oder Moodboards. Noise AI sucht darin nach Farben, Schnitten und Stilen, und du entscheidest, was davon stimmt.</p>
      {ai?.visionModel ? <Inspiration owner={id} receiver={new URL(ai.baseUrl).host} /> : (
        <div className="mt-6">
          <p>Dafür braucht OUTFITNOISE einen KI-Anbieter, der Bilder versteht. Dein Stilprofil kannst du auch ohne ausfüllen.</p>
          <Link href="/einstellungen#ki" className={buttonStyle({ look: "primary", size: "tall", className: "mt-5" })}>KI-Anbieter einrichten</Link>
        </div>
      )}
    </div>
  );
}
