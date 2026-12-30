"use client";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { discardDrafts } from "@/components/wardrobe/outfit-draft";
import { changePasswordAction, signOutAction, signOutOthersAction } from "@/app/actions/account";
import { createInvitationAction, deleteAccountAction, revokeInvitationAction } from "@/app/actions/settings";
import { Button, buttonStyle, Field, Input, Message, Select } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { LOCALE_LIST, LOCALES, type Locale } from "@/i18n/config";
import { PASSWORD } from "@/lib/domain/account";

export type InvitationView = { id: string; note: string | null; expiresAt: string; state: "open" | "used" | "revoked" | "expired" };
/** A full page load, so that nothing of this account stays in memory for the next person on this device. */
const leave = () => { discardDrafts(); window.location.replace("/anmelden"); };

function Invitations({ invitations }: { invitations: InvitationView[] }) {
  const t = useT();
  const format = useFormat();
  const [language, setLanguage] = useState<Locale>(t.locale);
  const router = useRouter();
  const [note, setNote] = useState("");
  const [url, setUrl] = useState("");
  const [state, setState] = useState<"" | "copied" | "failed">("");
  return (
    <section className="space-y-4">
      <h2>{t("settings.invitations.title")}</h2>
      <p className="text-small text-muted">{t("settings.invitations.text")}</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void createInvitationAction(note, language).then((r) => { setUrl(r.url); setNote(""); setState(""); router.refresh(); }, () => setState("failed")); }}>
        <div className="min-w-[min(10rem,100%)] flex-1"><Field label={t("settings.invitations.who")}><Input value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} /></Field></div>
        <div className="min-w-[min(10rem,100%)]"><Field label={t("settings.invitations.language")}><Select value={language} onChange={(e) => setLanguage(e.target.value as Locale)}>{LOCALE_LIST.map((l) => <option key={l} value={l} lang={l}>{LOCALES[l].nativeName}</option>)}</Select></Field></div>
        <Button type="submit">{t("settings.invitations.create")}</Button>
      </form>
      {url && (
        <div className="space-y-2">
          <Field label={t("settings.invitations.link")}><Input readOnly value={url} onFocus={(e) => e.target.select()} /></Field>
          <Button onClick={() => void navigator.clipboard.writeText(url).then(() => setState("copied"), () => setState("failed"))}>{t("settings.invitations.copy")}</Button>
        </div>
      )}
      <div aria-live="polite">{state === "copied" ? <Message tone="ok">{t("common.copied")}</Message> : state === "failed" ? <Message tone="error">{t("common.failed")}</Message> : null}</div>
      <ul className="divide-y divide-line">
        {invitations.map((i) => (
          <li key={i.id} className="flex min-h-11 flex-wrap items-center gap-3 py-1">
            <span className="flex-1 wrap-anywhere">{i.note ?? t("settings.invitations.unnamed")}<span className="block text-small text-muted">{t(`settings.invitations.state.${i.state}`, { date: format.day(new Date(i.expiresAt)) })}</span></span>
            {i.state === "open" && <Button size="small" onClick={() => void revokeInvitationAction(i.id).then(() => router.refresh(), () => setState("failed"))}>{t("settings.invitations.revoke")}</Button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AccountSection({ email, invitations }: { email: string; invitations: InvitationView[] | null }) {
  const t = useT();
  const [changed, change, changing] = useActionState(changePasswordAction, null);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  return (
    <>
      {invitations && <Invitations invitations={invitations} />}
      <section className="space-y-5">
        <h2>{t("settings.account.title")}</h2>
        <p className="text-muted">{email}</p>
        <details>
          <summary className="min-h-11 py-2.5">{t("settings.account.changePassword")}</summary>
          <form action={change} className="space-y-4 pt-2">
            <Field label={t("settings.account.currentPassword")}><Input name="current" type="password" autoComplete="current-password" required /></Field>
            <Field label={t("auth.newPassword")} hint={t("settings.account.newPasswordHint", { min: PASSWORD.min })}><Input name="next" type="password" autoComplete="new-password" minLength={PASSWORD.min} maxLength={PASSWORD.max} required /></Field>
            <Button type="submit" busy={changing}>{t("settings.account.changePassword")}</Button>
          </form>
        </details>
        <div aria-live="polite">{changed && <Message tone={changed.tone}>{changed.text}</Message>}{note && <Message tone={note.tone}>{note.text}</Message>}</div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void signOutAction().then(leave, () => setNote({ tone: "error", text: t("settings.account.signOutFailed") }))}>{t("settings.account.signOut")}</Button>
          <Button onClick={() => void signOutOthersAction().then(() => setNote({ tone: "ok", text: t("settings.account.othersSignedOut") }), () => setNote({ tone: "error", text: t("common.failed") }))}>{t("settings.account.signOutOthers")}</Button>
        </div>
        <div>
          <a href="/api/export" download className={buttonStyle({ look: "quiet", className: "hyphens-auto wrap-anywhere" })}>{t("settings.account.export")}</a>
          <p className="mt-2 text-small text-muted">{t("settings.account.exportText")}</p>
        </div>
        {deleting ? (
          <form className="space-y-4 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); void deleteAccountAction(password).then((r) => (r.ok ? leave() : setNote({ tone: "error", text: r.text! })), () => setNote({ tone: "error", text: t("settings.account.deleteOffline") })); }}>
            <p>{t("settings.account.deleteText")}</p>
            <Field label={t("settings.account.deletePassword")}><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <div className="flex flex-wrap gap-3"><Button onClick={() => setDeleting(false)}>{t("common.keep")}</Button><Button type="submit" look="danger">{t("settings.account.deleteFinal")}</Button></div>
          </form>
        ) : <Button look="plain" className="-ml-4 text-error" onClick={() => setDeleting(true)}>{t("settings.account.delete")}</Button>}
      </section>
    </>
  );
}
