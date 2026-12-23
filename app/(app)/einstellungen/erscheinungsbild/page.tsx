import { PageHeader } from "@/components/page-header";
import { ThemeStudio } from "@/components/themes/theme-studio";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { getAppearance } from "@/themes/server";
import { THEMES } from "@/themes/registry";

export const generateMetadata = titled("appearance");

export default async function AppearancePage() {
  await requirePageUser();
  const [t, { theme, mode }] = await Promise.all([getT(), getAppearance()]);
  return (
    <Localized use={["appearance", "themes", "rating", "today"]}>
      <div className="page max-w-6xl max-lg:pb-[calc(var(--dock)+env(safe-area-inset-bottom))]">
        <PageHeader title={t("appearance.title")} back="/einstellungen" backLabel={t("navigation.settings")} />
        <p className="mt-3 max-w-prose text-secondary">{t("appearance.description")}</p>
        <p className="meta mb-6 mt-2 text-muted">{t("appearance.currentTheme", { theme: THEMES[theme].name, mode: t(`appearance.mode.${mode}`) })}</p>
        <ThemeStudio />
      </div>
    </Localized>
  );
}
