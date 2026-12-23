import "server-only";
import { eq } from "drizzle-orm";
import { createTransport } from "nodemailer";
import { resolveLocale } from "@/i18n/config";
import { requestLocale } from "@/i18n/request";
import { translatorFor } from "@/i18n/translator";
import { profiles } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";

export const RESET_MINUTES = 30;

/** In the language the recipient uses in the app. Somebody who never signed in gets the language of the request. */
export async function sendPasswordResetMail(user: { id: string; email: string }, url: string): Promise<void> {
  const { smtpUrl, mailFrom } = env();
  if (!smtpUrl || !mailFrom) throw new Error("mail is not configured");
  try {
    const [saved] = await runAsUser(user.id, (tx) => tx.select({ locale: profiles.locale }).from(profiles).where(eq(profiles.userId, user.id)));
    const t = translatorFor(saved ? resolveLocale({ saved: saved.locale }) : await requestLocale());
    await createTransport(smtpUrl).sendMail({
      from: mailFrom, to: user.email, subject: t("mail.reset.subject"), text: t("mail.reset.body", { url, minutes: RESET_MINUTES }),
    });
  } catch {
    // The transport error can contain the SMTP credentials or the reset link, so neither reaches the log.
    console.error("password reset mail could not be sent");
  }
}
