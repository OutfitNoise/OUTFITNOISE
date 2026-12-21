import type { Metadata } from "next";
import { Images, Pencil } from "lucide-react";
import Link from "next/link";
import { ActionRow } from "@/components/action-row";
import { PageHeader } from "@/components/page-header";
import { buttonStyle } from "@/components/style";
import { ClearStyle } from "@/components/style-profile/clear-style";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { isEmpty, styleDna, toAnswers } from "@/lib/domain/style-profile";
import { STEPS } from "@/lib/domain/style-questions";
import { getProfile } from "@/lib/server/profile";

export const metadata: Metadata = { title: "Style DNA" };
const edit = (step: string) => `/stil/fragen?nur=1&schritt=${step}`;

export default async function StyleDna() {
  const { id } = await requirePageUser();
  const profile = await runAsUser(id, (tx) => getProfile(tx, id));
  const answers = toAnswers(profile);
  const { rows, summary } = styleDna(answers);
  return (
    <div className="page max-w-3xl">
      <PageHeader title="Style DNA" back="/einstellungen" backLabel="Einstellungen" />
      {rows.length ? (
        <>
          <p className="mt-4 max-w-prose text-sub">{summary}</p>
          <p className="mt-2 text-small text-muted">Zusammengestellt aus deinen Antworten, ohne KI.</p>
          <ul className="mt-8 border-t border-line">
            {rows.map((r) => (
              <li key={r.label}>
                <Link href={edit(r.step)} className="group flex min-h-16 items-center gap-4 border-b border-line py-3 hover:bg-hover active:bg-active">
                  <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4"><span className="meta block shrink-0 text-muted sm:w-36">{r.label}</span><span className="block font-condensed text-sub font-semibold">{r.value}</span></span>
                  <Pencil aria-label="Ändern" className="mr-1 size-5 shrink-0 text-muted group-hover:text-ink" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="mt-6 border-y border-line py-6">
          <h2>Noch nichts bekannt</h2>
          <p className="mt-2 max-w-prose text-secondary">Beantworte ein paar Fragen zu Stil, Farben und Schnitt. Daraus entsteht deine Style DNA, und Vorschläge passen besser zu dir.</p>
        </div>
      )}
      <Link href="/stil/fragen?schritt=du" className={buttonStyle({ look: rows.length ? "quiet" : "primary", size: "tall", className: "mt-8" })}>{rows.length ? "Alle Fragen durchgehen" : "Stilprofil anlegen"}</Link>
      <div className="mt-8 border-t border-line"><ActionRow href="/stil/inspiration" Icon={Images} title="Aus Bildern ableiten" text="Lieblingsoutfits oder Inspiration zeigen und Vorlieben bestätigen" /></div>
      <section className="mt-12">
        <h2>Alle Angaben</h2>
        <ul className="mt-3 border-t border-line">
          {STEPS.map((s) => (
            <li key={s.id}>
              <Link href={edit(s.id)} className="flex min-h-12 items-center justify-between gap-4 border-b border-line py-2 hover:bg-hover active:bg-active">
                <span>{s.title}</span><span className="shrink-0 text-small text-muted">{s.questions.filter((q) => !isEmpty(answers[q.key])).length} von {s.questions.length}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-small text-muted">{profile.shareBodyData ? "Größen und Angaben zum Körper gehen an deinen KI-Anbieter." : "Größen und Angaben zum Körper bleiben auf deinem Server."} Das änderst du unter „Über dich“.</p>
      </section>
      <ClearStyle />
    </div>
  );
}
