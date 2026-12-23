"use client";
import { Images, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { acceptPreferencesAction } from "@/app/actions/style";
import { Button, buttonStyle, Choice, IconButton, Message, Toggle } from "@/components/ui";
import { useT } from "@/i18n/client";
import { say } from "@/i18n/said";
import { KINDS, MAX_PICTURES } from "@/lib/domain/inspiration-kinds";
import { optionLabel, questionLabel } from "@/lib/domain/style-profile";
import { QUESTIONS } from "@/lib/domain/style-questions";
import { addShots, changeInspiration, discardInspiration, findingKey, readShots, stopInspiration, useInspiration } from "./inspiration-draft";

export function Inspiration({ owner, receiver }: { owner: string; receiver: string }) {
  const t = useT();
  const valueOf = (f: { feature: string; value: string }) => optionLabel(t, QUESTIONS.find((q) => q.key === f.feature)!, f.value);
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
    }).catch(() => ({ ok: false, text: t("styleProfile.inspiration.notTaken") }));
    setSaving(false);
    if (!result.ok) return changeInspiration({ error: result.text ?? t("common.failed") });
    setSaved(chosen.length);
    discardInspiration();
  }

  const strip = (
    <ul aria-label={t("styleProfile.inspiration.pictures")} className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {shots.map((s, i) => (
        <li key={s.key} className="relative">
          <img src={s.url} alt={t("styleProfile.inspiration.picture", { number: i + 1 })} className="aspect-3/4 w-full bg-raised object-cover" />
          {!found && !busy && <IconButton label={t("styleProfile.inspiration.removePicture", { number: i + 1 })} className="absolute right-0 top-0 bg-background/80" onClick={() => { URL.revokeObjectURL(s.url); changeInspiration({ shots: shots.filter((o) => o !== s), error: "" }); }}><X aria-hidden className="size-5" /></IconButton>}
        </li>
      ))}
    </ul>
  );
  const problem = <div aria-live="polite">{error && <Message tone="error">{say(t, error)}</Message>}</div>;

  if (found) {
    const groups = [...new Set(found.findings.map((f) => f.feature))];
    const nothing = !found.findings.length && !found.notes.length;
    return (
      <div className="mt-6 space-y-8">
        {strip}
        <div>
          <h2 ref={heading} tabIndex={-1} className="outline-none">{nothing ? t("styleProfile.inspiration.nothing") : t("styleProfile.inspiration.check")}</h2>
          <p className="mt-2 max-w-prose text-secondary">{nothing ? t("styleProfile.inspiration.nothingText") : t("styleProfile.inspiration.checkText")}</p>
        </div>
        {groups.map((feature) => (
          <section key={feature}>
            <h3>{questionLabel(t, { key: feature })}</h3>
            <div role="group" aria-label={questionLabel(t, { key: feature })} className="mt-2 flex flex-wrap gap-2">
              {found.findings.filter((f) => f.feature === feature).map((f) => (
                <Button key={f.value} size="small" aria-pressed={chosen.includes(findingKey(f))} onClick={() => flip(findingKey(f))}>
                  {valueOf(f)}{shots.length > 1 && <span className="font-mono text-small font-normal"><span aria-hidden>{f.pictures}/{shots.length}</span><span className="sr-only">{t("styleProfile.inspiration.onPictures", { pictures: f.pictures, all: shots.length })}</span></span>}
                </Button>
              ))}
            </div>
            {found.findings.filter((f) => f.feature === feature && f.against).map((f) => <p key={f.value} className="mt-2 text-small text-muted">{t("styleProfile.inspiration.against", { value: valueOf(f) })}</p>)}
          </section>
        ))}
        {found.notes.length > 0 && (
          <section>
            <h3>{t("styleProfile.inspiration.memory")}</h3>
            {found.notes.map((note) => <Toggle key={note} label={note} checked={chosen.includes(note)} onChange={() => flip(note)} />)}
          </section>
        )}
        {problem}
        <div className="flex flex-wrap gap-3">
          {!nothing && <Button look="primary" size="tall" className="flex-1" busy={saving} disabled={saving || !chosen.length} onClick={accept}>{t("styleProfile.inspiration.accept", { count: chosen.length })}</Button>}
          <Button size="tall" disabled={saving} onClick={discardInspiration}>{nothing ? t("styleProfile.inspiration.otherPictures") : t("styleProfile.inspiration.discard")}</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-6 space-y-6">
      {saved > 0 && <div className="border-l-2 border-primary pl-4"><p role="status">{t("styleProfile.inspiration.taken", { count: saved })}</p><Link href="/stil" className="link inline-flex min-h-11 items-center">{t("styleProfile.inspiration.seeDna")}</Link></div>}
      {shots.length > 0 && strip}
      {!busy && shots.length < MAX_PICTURES && (
        <label className={buttonStyle({ look: shots.length ? "quiet" : "primary", size: "tall", className: "w-full cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus" })}>
          <Images aria-hidden className="size-5" />{shots.length ? t("styleProfile.inspiration.more") : t("styleProfile.inspiration.choose")}
          <input type="file" accept="image/*" multiple onChange={add} className="sr-only" />
        </label>
      )}
      {shots.length > 0 && (
        <>
          <Choice legend={t("styleProfile.inspiration.kind")} options={KINDS.map((value) => ({ value, label: t(`styleProfile.kinds.${value}`) }))} value={kind} onChange={(k) => changeInspiration({ kind: k })} />
          <p className="text-small text-muted">{t.rich("styleProfile.inspiration.privacy", { receiver, strong: (text) => <strong className="font-medium text-ink">{text}</strong> })}</p>
          <Button look="primary" size="tall" className="w-full" busy={busy} disabled={busy || !kind} onClick={() => void readShots()}>{busy ? t("styleProfile.inspiration.reading") : t("styleProfile.inspiration.send")}</Button>
          {busy && <Button look="plain" className="w-full" onClick={stopInspiration}>{t("common.cancel")}</Button>}
        </>
      )}
      {problem}
    </div>
  );
}
