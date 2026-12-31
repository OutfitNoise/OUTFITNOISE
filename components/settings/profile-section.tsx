"use client";
import { Bookmark, Fingerprint } from "lucide-react";
import { useState } from "react";
import { saveProfileAction, type ProfileInput } from "@/app/actions/settings";
import { ActionRow } from "@/components/action-row";
import { Button, Choice, Field, Input, Message, Select, Toggle } from "@/components/ui";
import { useT } from "@/i18n/client";
import { OCCASION_IDS, occasionLabel } from "@/lib/domain/day";
import type { Profile } from "@/lib/server/profile";
import { PlaceSearch } from "@/components/place-search";

const list = (text: string) => text.split(",").map((t) => t.trim()).filter(Boolean);
const COMMUTE = ["bike", "walk", "transit", "car"] as const;

export function ProfileSection({ profile }: { profile: Profile }) {
  const t = useT();
  const [draft, setDraft] = useState({
    neverTerms: profile.neverTerms.join(", "), commute: profile.commute, defaultOccasion: profile.defaultOccasion, storeRatingPhotos: profile.storeRatingPhotos,
  });
  const [place, setPlace] = useState<ProfileInput["place"]>(profile.latitude === null ? null : { name: profile.locationName ?? "", latitude: profile.latitude, longitude: profile.longitude! });
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof draft>) => { setDraft({ ...draft, ...change }); setNote(null); };
  async function save() {
    setBusy(true);
    const input: ProfileInput = { ...draft, neverTerms: list(draft.neverTerms), place };
    setNote(await saveProfileAction(input).catch(() => ({ ok: false, text: t("common.offline.inputKept") })));
    setBusy(false);
  }
  return (
    <section aria-labelledby="profil" className="space-y-5">
      <h2 id="profil">{t("settings.profile.title")}</h2>
      <div id="ort">
        <p className="text-small font-medium">{t("settings.profile.place")}</p>
        {place ? (
          <div className="flex flex-wrap items-center gap-3"><p className="flex-1">{place.name}</p><Button size="small" onClick={() => { setPlace(null); setNote(null); }}>{t("common.change")}</Button></div>
        ) : <PlaceSearch onPick={({ name, latitude, longitude }) => { setPlace({ name, latitude, longitude }); setNote(null); }} />}
        <p className="mt-1 text-small text-muted">{t.rich("settings.profile.placePrivacy", { link: (text) => <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="link inline-flex py-1">{text}</a> })}</p>
      </div>
      <Choice legend={t("settings.profile.commute")} hint={t("settings.profile.commuteHint")} options={COMMUTE.map((value) => ({ value, label: t(`settings.profile.commutes.${value}`) }))} value={draft.commute} onChange={(commute) => set({ commute })} />
      <Field label={t("settings.profile.occasion")} hint={t("settings.profile.occasionHint")}><Select value={draft.defaultOccasion} onChange={(e) => set({ defaultOccasion: e.target.value })}>{OCCASION_IDS.map((id) => <option key={id} value={id}>{occasionLabel(t, id)}</option>)}</Select></Field>

      <h2 id="stil" className="pt-6">{t("settings.profile.style")}</h2>
      <div className="border-t border-line">
        <ActionRow href="/stil" Icon={Fingerprint} title={t("navigation.styleDna")} text={t("settings.profile.styleDnaText")} />
        <ActionRow href="/einstellungen/memory" Icon={Bookmark} title={t("settings.memory.title")} text={t("settings.profile.memoryText")} />
      </div>
      <Field label={t("settings.profile.never")} hint={t("settings.profile.neverHint")}><Input value={draft.neverTerms} placeholder={t("settings.profile.neverExample")} onChange={(e) => set({ neverTerms: e.target.value })} /></Field>
      <Toggle label={t("settings.profile.keepPhotos")} hint={t("settings.profile.keepPhotosHint")} checked={draft.storeRatingPhotos} onChange={(storeRatingPhotos) => set({ storeRatingPhotos })} />
      <div className="flex flex-wrap items-center gap-4">
        <Button look="primary" size="tall" busy={busy} onClick={save}>{t("common.save")}</Button>
        <div aria-live="polite">{note && <Message tone={note.ok ? "ok" : "error"}>{note.text}</Message>}</div>
      </div>
    </section>
  );
}
