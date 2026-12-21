"use client";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { discardDrafts } from "@/components/wardrobe/outfit-draft";
import { changePasswordAction, signOutAction, signOutOthersAction } from "@/app/actions/account";
import { createInvitationAction, deleteAccountAction, revokeInvitationAction } from "@/app/actions/settings";
import { Button, buttonStyle, Field, Input, Message } from "@/components/ui";

export type InvitationView = { id: string; note: string | null; expiresAt: string; state: "open" | "used" | "revoked" | "expired" };
const STATE = { open: "offen", used: "benutzt", revoked: "zurückgezogen", expired: "abgelaufen" } as const;
/** A full page load, so that nothing of this account stays in memory for the next person on this device. */
const leave = () => { discardDrafts(); window.location.replace("/anmelden"); };

function Invitations({ invitations }: { invitations: InvitationView[] }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [url, setUrl] = useState("");
  const [state, setState] = useState<"" | "copied" | "failed">("");
  return (
    <section className="space-y-4">
      <h2>Einladungen</h2>
      <p className="text-small text-muted">Jede eingeladene Person bekommt einen eigenen Closet. Du siehst davon nichts.</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void createInvitationAction(note).then((r) => { setUrl(r.url); setNote(""); setState(""); router.refresh(); }, () => setState("failed")); }}>
        <div className="min-w-40 flex-1"><Field label="Für wen?"><Input value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} /></Field></div>
        <Button type="submit">Link erstellen</Button>
      </form>
      {url && (
        <div className="space-y-2">
          <Field label="Nur jetzt sichtbar, einmal benutzbar, 7 Tage gültig"><Input readOnly value={url} onFocus={(e) => e.target.select()} /></Field>
          <Button onClick={() => void navigator.clipboard.writeText(url).then(() => setState("copied"), () => setState("failed"))}>Link kopieren</Button>
        </div>
      )}
      <div aria-live="polite">{state === "copied" ? <Message tone="ok">Kopiert.</Message> : state === "failed" ? <Message tone="error">Das hat nicht geklappt.</Message> : null}</div>
      <ul className="divide-y divide-line">
        {invitations.map((i) => (
          <li key={i.id} className="flex min-h-11 items-center justify-between gap-3 py-1">
            <span>{i.note ?? "Ohne Namen"}<span className="block text-small text-muted">{STATE[i.state]}{i.state === "open" && ` bis ${new Date(i.expiresAt).toLocaleDateString("de-DE")}`}</span></span>
            {i.state === "open" && <Button size="small" onClick={() => void revokeInvitationAction(i.id).then(() => router.refresh(), () => setState("failed"))}>Zurückziehen</Button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AccountSection({ email, invitations }: { email: string; invitations: InvitationView[] | null }) {
  const [changed, change, changing] = useActionState(changePasswordAction, null);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  return (
    <>
      {invitations && <Invitations invitations={invitations} />}
      <section className="space-y-5">
        <h2>Konto</h2>
        <p className="text-muted">{email}</p>
        <details>
          <summary className="min-h-11 py-2.5">Passwort ändern</summary>
          <form action={change} className="space-y-4 pt-2">
            <Field label="Bisheriges Passwort"><Input name="current" type="password" autoComplete="current-password" required /></Field>
            <Field label="Neues Passwort" hint="Mindestens 10 Zeichen. Andere Geräte werden abgemeldet."><Input name="next" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></Field>
            <Button type="submit" busy={changing}>Passwort ändern</Button>
          </form>
        </details>
        <div aria-live="polite">{changed && <Message tone={changed.tone}>{changed.text}</Message>}{note && <Message tone={note.tone}>{note.text}</Message>}</div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void signOutAction().then(leave, () => setNote({ tone: "error", text: "Abmelden hat nicht geklappt. Prüfe deine Verbindung." }))}>Abmelden</Button>
          <Button onClick={() => void signOutOthersAction().then(() => setNote({ tone: "ok", text: "Alle anderen Geräte sind abgemeldet." }), () => setNote({ tone: "error", text: "Das hat nicht geklappt." }))}>Andere Geräte abmelden</Button>
        </div>
        <div>
          <a href="/api/export" download className={buttonStyle({ look: "quiet" })}>Meine Daten herunterladen</a>
          <p className="mt-2 text-small text-muted">Eine JSON-Datei mit Profil, Closet, Outfits und Beurteilungen. Fotos und dein API-Key sind nicht dabei.</p>
        </div>
        {deleting ? (
          <form className="space-y-4 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); void deleteAccountAction(password).then((r) => (r.ok ? leave() : setNote({ tone: "error", text: r.text! })), () => setNote({ tone: "error", text: "Keine Verbindung. Es wurde nichts gelöscht." })); }}>
            <p>Konto, Closet, Fotos und KI-Zugang werden sofort gelöscht. In Sicherungen des Servers bleiben sie, bis diese ablaufen.</p>
            <Field label="Zur Bestätigung dein Passwort"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <div className="flex flex-wrap gap-3"><Button onClick={() => setDeleting(false)}>Behalten</Button><Button type="submit" look="danger">Konto endgültig löschen</Button></div>
          </form>
        ) : <Button look="plain" className="-ml-4 text-error" onClick={() => setDeleting(true)}>Konto löschen</Button>}
      </section>
    </>
  );
}
