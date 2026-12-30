import { Images, Pencil } from "lucide-react";
import Link from "next/link";
import { ActionRow } from "@/components/action-row";
import { PageHeader } from "@/components/page-header";
import { buttonStyle } from "@/components/style";
import { ClearStyle } from "@/components/style-profile/clear-style";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { isEmpty, stepText, styleDna, toAnswers } from "@/lib/domain/style-profile";
import { STEPS } from "@/lib/domain/style-questions";
import { getProfile } from "@/lib/server/profile";

export const generateMetadata = titled("style");
const edit = (step: string) => `/stil/fragen?nur=1&schritt=${step}`;

export default async function StyleDna() {
  const { id } = await requirePageUser();
  const profile = await runAsUser(id, (tx) => getProfile(tx, id));
  const t = await getT();
  const answers = toAnswers(profile);
  const { rows, summary } = styleDna(t, answers);
  return (
    <div className="page max-w-3xl">
      <PageHeader title={t("metadata.style")} back="/einstellungen" backLabel={t("navigation.settings")} />
      {rows.length ? (
        <>
          <p className="mt-4 max-w-prose text-sub">{summary}</p>
          <p className="mt-2 text-small text-muted">{t("styleProfile.page.made")}</p>
          <ul className="mt-8 border-t border-line">
            {rows.map((r) => (
              <li key={r.label}>
                <Link href={edit(r.step)} className="group flex min-h-16 items-center gap-4 border-b border-line py-3 hover:bg-hover active:bg-active">
                  <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-4"><span className="meta block shrink-0 text-muted sm:w-36">{r.label}</span><span className="block type-name text-sub">{r.value}</span></span>
                  <Pencil aria-label={t("common.change")} className="mr-1 size-5 shrink-0 text-muted group-hover:text-ink" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="mt-6 border-y border-line py-6">
          <h2>{t("styleProfile.page.emptyTitle")}</h2>
          <p className="mt-2 max-w-prose text-secondary">{t("styleProfile.page.emptyText")}</p>
        </div>
      )}
      <Link href="/stil/fragen?schritt=du" className={buttonStyle({ look: rows.length ? "quiet" : "primary", size: "tall", className: "mt-8" })}>{rows.length ? t("styleProfile.page.all") : t("styleProfile.page.create")}</Link>
      <div className="mt-8 border-t border-line"><ActionRow href="/stil/inspiration" Icon={Images} title={t("styleProfile.page.fromPictures")} text={t("styleProfile.page.fromPicturesText")} /></div>
      <section className="mt-12">
        <h2>{t("styleProfile.page.answers")}</h2>
        <ul className="mt-3 border-t border-line">
          {STEPS.map((s) => (
            <li key={s.id}>
              <Link href={edit(s.id)} className="flex min-h-12 items-center justify-between gap-4 border-b border-line py-2 hover:bg-hover active:bg-active">
                <span className="hyphens-auto wrap-anywhere">{stepText(t, s.id, "title")}</span><span className="shrink-0 text-small text-muted">{t("styleProfile.page.count", { given: s.questions.filter((q) => !isEmpty(answers[q.key])).length, all: s.questions.length })}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-small text-muted">{profile.shareBodyData ? t("styleProfile.page.shared") : t("styleProfile.page.private")}</p>
      </section>
      <Localized use={["styleProfile"]}><ClearStyle /></Localized>
    </div>
  );
}
