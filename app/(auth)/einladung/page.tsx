import { titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { JoinForm } from "./join-form";

export const generateMetadata = titled("invitation");
export default async function Invitation() {
  const t = await getT();
  return (
    <>
      <h1 className="ornament">{t("auth.invitation.title")}</h1>
      <p className="mt-3 text-muted">{t("auth.invitation.text")}</p>
      <JoinForm />
    </>
  );
}
