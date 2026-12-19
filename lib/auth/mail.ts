import "server-only";
import { createTransport } from "nodemailer";
import { env } from "@/lib/env";

export async function sendPasswordResetMail(to: string, url: string): Promise<void> {
  const { smtpUrl, mailFrom } = env();
  if (!smtpUrl || !mailFrom) throw new Error("mail is not configured");
  try {
    await createTransport(smtpUrl).sendMail({
      from: mailFrom,
      to,
      subject: "Neues Passwort für OUTFITNOISE",
      text: `Über diesen Link vergibst du ein neues Passwort. Er gilt 30 Minuten und nur einmal.\n\n${url}\n\nDu hast das nicht angefordert? Dann brauchst du nichts zu tun.`,
    });
  } catch {
    // The transport error can contain the SMTP credentials or the reset link, so neither reaches the log.
    console.error("password reset mail could not be sent");
  }
}
