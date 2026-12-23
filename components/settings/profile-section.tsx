"use client";
import { Bookmark, Fingerprint } from "lucide-react";
import { useState } from "react";
import { searchPlacesAction } from "@/app/actions/day";
import { saveProfileAction, type ProfileInput } from "@/app/actions/settings";
import { ActionRow } from "@/components/action-row";
import { Button, Choice, Field, Input, Message, Select, Toggle } from "@/components/ui";
import { useT } from "@/i18n/client";
import { OCCASION_IDS, occasionLabel } from "@/lib/domain/day";
import type { Profile } from "@/lib/server/profile";
import type { Place } from "@/lib/server/weather";

const list = (text: string) => text.split(",").map((t) => t.trim()).filter(Boolean);
const COMMUTE = ["bike", "walk", "transit", "car"] as const;

export function ProfileSection({ profile }: { profile: Profile }) {
  const t = useT();
  const [draft, setDraft] = useState({
    neverTerms: profile.neverTerms.join(", "), commute: profile.commute, defaultOccasion: profile.defaultOccasion, storeRatingPhotos: profile.storeRatingPhotos,
  });
  const [place, setPlace] = useState<ProfileInput["place"]>(profile.latitude === null ? null : { name: profile.locationName ?? "", latitude: profile.latitude, longitude: profile.longitude!, timezone: profile.timezone });
  const [query, setQuery] = useState("");
  const [places, setPlaces] = useState<Place[] | "failed" | null>(null);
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
          <div className="flex items-center justify-between gap-3"><p>{place.name}</p><Button size="small" onClick={() => setPlace(null)}>{t("common.change")}</Button></div>
        ) : (
          <form className="mt-1 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (query.trim().length > 1) void searchPlacesAction(query).then((p) => setPlaces(p ?? "failed"), () => setPlaces("failed")); }}>
            <Input aria-label={t("settings.profile.placeSearch")} className="min-w-32 flex-1" value={query} placeholder={t("settings.profile.placeExample")} onChange={(e) => setQuery(e.target.value)} /><Button type="submit">{t("common.search")}</Button>
          </form>
        )}
        {!place && places === "failed" && <Message tone="error" className="mt-2">{t("settings.profile.placeOffline")}</Message>}
        {!place && Array.isArray(places) && (places.length === 0 ? <Message className="mt-2">{t("settings.profile.placeNone")}</Message> : (
          <ul className="mt-2 divide-y divide-line">
            {places.map((p) => <li key={`${p.latitude},${p.longitude}`}><button type="button" className="min-h-11 w-full py-2 text-left active:opacity-60" onClick={() => { setPlace({ name: p.name, latitude: p.latitude, longitude: p.longitude, timezone: p.timezone }); setPlaces(null); setNote(null); }}>{p.label}</button></li>)}
          </ul>
        ))}
        <p className="mt-1 text-small text-muted">{t("settings.profile.placePrivacy")}</p>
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
