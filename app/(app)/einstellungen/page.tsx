import { AccountSection, type InvitationView } from "@/components/settings/account-section";
import { AiSection } from "@/components/settings/ai-section";
import { LanguageSection } from "@/components/settings/language-section";
import { ProfileSection } from "@/components/settings/profile-section";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { defaultProviderOffer } from "@/lib/ai/client";
import { readAiSettings } from "@/lib/ai/credentials";
import { tokensUsed } from "@/lib/ai/limits";
import { requirePageUser } from "@/lib/auth/session";
import { authPool } from "@/lib/db/pools";
import { runAsUser } from "@/lib/db/user-transaction";
import { getProfile } from "@/lib/server/profile";

export const generateMetadata = titled("settings");

async function invitations(): Promise<InvitationView[]> {
  const { rows } = await authPool().query(`SELECT id, note, expires_at AS "expiresAt",
    CASE WHEN used_at IS NOT NULL THEN 'used' WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at < now() THEN 'expired' ELSE 'open' END AS state
    FROM auth.invitation ORDER BY created_at DESC LIMIT 20`);
  return rows.map((r) => ({ ...r, expiresAt: r.expiresAt.toISOString() }));
}

export default async function SettingsPage() {
  const user = await requirePageUser();
  const { profile, ai, tokens } = await runAsUser(user.id, async (tx) => ({
    profile: await getProfile(tx, user.id),
    ai: await readAiSettings(tx, user.id),
    tokens: await tokensUsed(tx),
  }));
  const t = await getT();
  return (
    <Localized use={["settings", "auth", "aiErrors"]}>
    <div className="page max-w-2xl space-y-14">
      <h1>{t("settings.title")}</h1>
      <LanguageSection formats={profile.formats} timeZone={profile.timezone} />
      <ProfileSection profile={profile} />
      <AiSection settings={ai} offer={defaultProviderOffer()} tokens={tokens} />
      <AccountSection email={user.email} invitations={user.role === "operator" ? await invitations() : null} />
    </div>
    </Localized>
  );
}
