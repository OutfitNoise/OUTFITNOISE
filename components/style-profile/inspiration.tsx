"use client";
import { Images, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { acceptPreferencesAction } from "@/app/actions/style";
import { Button, buttonStyle, Choice, IconButton, Message, Toggle } from "@/components/ui";
import { KINDS, MAX_PICTURES } from "@/lib/domain/inspiration";
import { addShots, changeInspiration, discardInspiration, findingKey, readShots, stopInspiration, useInspiration } from "./inspiration-draft";

export function Inspiration({ owner, receiver }: { owner: string; receiver: string }) {
  const { shots, kind, busy, error, found, chosen } = useInspiration(owner);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (found) heading.current?.focus(); }, [found]);

  function add(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    setSaved(0);
    if (files.length) addShots(owner, files);
  }
  const flip = (key: string) => changeInspiration({ chosen: chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key] });
  async function accept() {
    if (!found || !kind) return;
    setSaving(true);
    const result = await acceptPreferencesAction({
      kind, chosen: found.findings.filter((f) => chosen.includes(findingKey(f))).map(({ feature, value }) => ({ feature, value })), notes: found.notes.filter((n) => chosen.includes(n)),
    }).catch(() => ({ ok: false, text: "Keine Verbindung. Es wurde nichts übernommen." }));
    setSaving(false);
    if (!result.ok) return changeInspiration({ error: result.text ?? "Das hat nicht geklappt." });
    setSaved(chosen.length);
    discardInspiration();
  }

  const strip = (
    <ul aria-label="Deine Bilder" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {shots.map((s, i) => (
        <li key={s.key} className="relative">
          <img src={s.url} alt={`Bild ${i + 1}`} className="aspect-3/4 w-full bg-raised object-cover" />
          {!found && !busy && <IconButton label={`Bild ${i + 1} entfernen`} className="absolute right-0 top-0 bg-background/80" onClick={() => { URL.revokeObjectURL(s.url); changeInspiration({ shots: shots.filter((o) => o !== s), error: "" }); }}><X aria-hidden className="size-5" /></IconButton>}
        </li>
      ))}
    </ul>
  );
  const problem = <div aria-live="polite">{error && <Message tone="error">{error}</Message>}</div>;

  if (found) {
    const groups = [...new Set(found.findings.map((f) => f.label))];
    const nothing = !found.findings.length && !found.notes.length;
    return (
      <div className="mt-6 space-y-8">
        {strip}
        <div>
          <h2 ref={heading} tabIndex={-1} className="outline-none">{nothing ? "Nichts Neues" : "Stimmt das?"}</h2>
          <p className="mt-2 max-w-prose text-secondary">{nothing ? "Was auf den Bildern klar zu sehen ist, steht schon in deinem Stilprofil." : "Das ist auf deinen Bildern zu sehen und fehlt noch in deinem Stilprofil. Übernommen wird nur, was markiert ist."}</p>
        </div>
        {groups.map((label) => (
          <section key={label}>
            <h3>{label}</h3>
            <div role="group" aria-label={label} className="mt-2 flex flex-wrap gap-2">
              {found.findings.filter((f) => f.label === label).map((f) => (
                <Button key={f.value} size="small" aria-pressed={chosen.includes(findingKey(f))} onClick={() => flip(findingKey(f))}>
                  {f.value}{shots.length > 1 && <span className="font-mono text-small font-normal"><span className="sr-only">, auf </span>{f.pictures}/{shots.length}<span className="sr-only"> Bildern</span></span>}
                </Button>
              ))}
            </div>
            {found.findings.filter((f) => f.label === label && f.against).map((f) => <p key={f.value} className="mt-2 text-small text-muted">„{f.value}“ meidest du laut Stilprofil. Markiere es nur, wenn das nicht mehr stimmt.</p>)}
          </section>
        ))}
        {found.notes.length > 0 && (
          <section>
            <h3>Für Noise AI Memory</h3>
            {found.notes.map((note) => <Toggle key={note} label={note} checked={chosen.includes(note)} onChange={() => flip(note)} />)}
          </section>
        )}
        {problem}
        <div className="flex flex-wrap gap-3">
          {!nothing && <Button look="primary" size="tall" className="flex-1" busy={saving} disabled={saving || !chosen.length} onClick={accept}>{chosen.length === 1 ? "1 Angabe übernehmen" : `${chosen.length} Angaben übernehmen`}</Button>}
          <Button size="tall" disabled={saving} onClick={discardInspiration}>{nothing ? "Andere Bilder" : "Verwerfen"}</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-6 space-y-6">
      {saved > 0 && <div className="border-l-2 border-primary pl-4"><p role="status">{saved === 1 ? "1 Angabe steht" : `${saved} Angaben stehen`} jetzt in deinem Profil.</p><Link href="/stil" className="link inline-flex min-h-11 items-center">Style DNA ansehen</Link></div>}
      {shots.length > 0 && strip}
      {!busy && shots.length < MAX_PICTURES && (
        <label className={buttonStyle({ look: shots.length ? "quiet" : "primary", size: "tall", className: "w-full cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus" })}>
          <Images aria-hidden className="size-5" />{shots.length ? "Weitere Bilder" : "Bilder auswählen"}
          <input type="file" accept="image/*" multiple onChange={add} className="sr-only" />
        </label>
      )}
      {shots.length > 0 && (
        <>
          <Choice legend="Was zeigen die Bilder?" options={KINDS} value={kind} onChange={(k) => changeInspiration({ kind: k })} />
          <p className="text-small text-muted">Die Bilder gehen zusammen in einer Anfrage an <strong className="font-medium text-ink">{receiver}</strong>, verkleinert und ohne Standort. Auch Personen darauf sind dort zu sehen. OUTFITNOISE speichert die Bilder nicht.</p>
          <Button look="primary" size="tall" className="w-full" busy={busy} disabled={busy || !kind} onClick={() => void readShots()}>{busy ? "Wird angesehen …" : "Senden und Vorlieben finden"}</Button>
          {busy && <Button look="plain" className="w-full" onClick={stopInspiration}>Abbrechen</Button>}
        </>
      )}
      {problem}
    </div>
  );
}
