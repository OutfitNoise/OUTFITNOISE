import "server-only";
import { eq } from "drizzle-orm";
import { LOCALES, resolveLocale } from "@/i18n/config";
import { formatterFor } from "@/i18n/format";
import type { PromptLanguage } from "@/lib/ai/prompts";
import { profiles } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";

/** The language a person reads, for every prompt whose answer they see. */
export async function languageOf(userId: string): Promise<PromptLanguage> {
  const [row] = await runAsUser(userId, (tx) => tx.select({ locale: profiles.locale, formats: profiles.formats }).from(profiles).where(eq(profiles.userId, userId)));
  const language = resolveLocale({ saved: row?.locale });
  const format = formatterFor({ locale: language, formats: row?.formats });
  return { language, locale: format.tag, responseLanguage: LOCALES[language].name, measurementSystem: format.units, currency: "EUR" };
}
