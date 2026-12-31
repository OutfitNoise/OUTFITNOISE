import { BookOpen, Palette } from "lucide-react";
import { ActionRow } from "@/components/action-row";
import { AboutSection } from "@/components/settings/about-section";
import { AccountSection, type InvitationView } from "@/components/settings/account-section";
import { AiSection } from "@/components/settings/ai-section";
import { InstallSection } from "@/components/settings/install-section";
import { LanguageSection } from "@/components/settings/language-section";
import { ProfileSection } from "@/components/settings/profile-section";
import { SettingsTabs } from "@/components/settings/settings-tabs";
import { Localized, titled } from "@/i18n/localized";
import { getLocale, getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { authPool } from "@/lib/db/pools";
import { runAsUser } from "@/lib/db/user-transaction";
import { docsUrl } from "@/lib/docs";
import { readAiSection } from "@/lib/server/ai-section";
import { getProfile } from "@/lib/server/profile";
import { THEMES } from "@/themes/registry";
import { getAppearance } from "@/themes/server";

export const generateMetadata = titled("settings");

async function invitations(): Promise<InvitationView[]> {
  const { rows } = await authPool().query(`SELECT id, note, expires_at AS "expiresAt",
    CASE WHEN used_at IS NOT NULL THEN 'used' WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at < now() THEN 'expired' ELSE 'open' END AS state
    FROM auth.invitation ORDER BY created_at DESC LIMIT 20`);
  return rows.map((r) => ({ ...r, expiresAt: r.expiresAt.toISOString() }));
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ openrouter?: string | string[] }> }) {
  const user = await requirePageUser();
  const query = await searchParams;
  const { profile, ai } = await runAsUser(user.id, async (tx) => ({
    profile: await getProfile(tx, user.id),
    ai: await readAiSection(tx, user.id, query),
  }));
  const [t, locale, appearance] = await Promise.all([getT(), getLocale(), getAppearance()]);
  return (
    <Localized use={["settings", "places", "auth", "aiErrors"]}>
    <div className="page max-w-2xl space-y-6">
      <header><h1 className="ornament">{t("settings.title")}</h1><p className="mt-2 max-w-prose text-secondary">{t("settings.intro")}</p></header>
      <SettingsTabs panels={{
        allgemein: <>
          <section id="erscheinungsbild" className="border-t border-line">
            <ActionRow href="/einstellungen/erscheinungsbild" Icon={Palette} title={t("appearance.title")} text={t("appearance.currentTheme", { theme: THEMES[appearance.theme].name, mode: t(`appearance.mode.${appearance.mode}`) })} />
            <ActionRow href={docsUrl(locale)} Icon={BookOpen} title={t("navigation.docs")} text={t("settings.docsText")} />
          </section>
          <LanguageSection formats={profile.formats} timeZone={profile.timezone} />
          <InstallSection />
          <AboutSection operator={user.role === "operator"} />
        </>,
        alltag: <ProfileSection profile={profile} />,
        ki: <AiSection {...ai} />,
        konto: <AccountSection email={user.email} invitations={user.role === "operator" ? await invitations() : null} />,
      }} />
    </div>
    </Localized>
  );
}
