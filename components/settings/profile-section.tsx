"use client";
import { Bookmark, Fingerprint } from "lucide-react";
import { useState } from "react";
import { searchPlacesAction } from "@/app/actions/day";
import { saveProfileAction, type ProfileInput } from "@/app/actions/settings";
import { ActionRow } from "@/components/action-row";
import { Button, Choice, Field, Input, Message, Select, Toggle } from "@/components/ui";
import { OCCASIONS } from "@/lib/domain/day";
import type { Profile } from "@/lib/server/profile";
import type { Place } from "@/lib/server/weather";

const list = (text: string) => text.split(",").map((t) => t.trim()).filter(Boolean);
const COMMUTE = [{ value: "bike", label: "Mit dem Rad" }, { value: "walk", label: "Zu Fuß" }, { value: "transit", label: "Bus und Bahn" }, { value: "car", label: "Mit dem Auto" }] as const;

export function ProfileSection({ profile }: { profile: Profile }) {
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
    setNote(await saveProfileAction(input).catch(() => ({ ok: false, text: "Keine Verbindung. Deine Eingaben stehen noch hier." })));
    setBusy(false);
  }
  return (
    <section aria-labelledby="profil" className="space-y-5">
      <h2 id="profil">Dein Alltag</h2>
      <div id="ort">
        <p className="text-small font-medium">Ort für das Wetter</p>
        {place ? (
          <div className="flex items-center justify-between gap-3"><p>{place.name}</p><Button size="small" onClick={() => setPlace(null)}>Ändern</Button></div>
        ) : (
          <form className="mt-1 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (query.trim().length > 1) void searchPlacesAction(query).then((p) => setPlaces(p ?? "failed"), () => setPlaces("failed")); }}>
            <Input aria-label="Ort suchen" className="min-w-32 flex-1" value={query} placeholder="Stadt oder Postleitzahl" onChange={(e) => setQuery(e.target.value)} /><Button type="submit">Suchen</Button>
          </form>
        )}
        {!place && places === "failed" && <Message tone="error" className="mt-2">Die Ortssuche antwortet gerade nicht. Versuch es später noch einmal.</Message>}
        {!place && Array.isArray(places) && (places.length === 0 ? <Message className="mt-2">Kein Ort gefunden.</Message> : (
          <ul className="mt-2 divide-y divide-line">
            {places.map((p) => <li key={`${p.latitude},${p.longitude}`}><button type="button" className="min-h-11 w-full py-2 text-left active:opacity-60" onClick={() => { setPlace({ name: p.name, latitude: p.latitude, longitude: p.longitude, timezone: p.timezone }); setPlaces(null); setNote(null); }}>{p.label}</button></li>)}
          </ul>
        ))}
        <p className="mt-1 text-small text-muted">Die Suche und die Koordinaten gehen an Open-Meteo, sonst an niemanden.</p>
      </div>
      <Choice legend="So bist du meistens unterwegs" options={COMMUTE} value={draft.commute} onChange={(commute) => set({ commute })} />
      <Field label="Üblicher Anlass"><Select value={draft.defaultOccasion} onChange={(e) => set({ defaultOccasion: e.target.value })}>{Object.entries(OCCASIONS).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}</Select></Field>

      <h2 id="stil" className="pt-6">Dein Stil</h2>
      <div className="border-t border-line">
        <ActionRow href="/stil" Icon={Fingerprint} title="Style DNA" text="Dein Stilprofil ansehen und ändern" />
        <ActionRow href="/einstellungen/memory" Icon={Bookmark} title="Noise AI Memory" text="Was Noise AI sich merkt und was es gelernt hat" />
      </div>
      <Field label="Trage ich nie" hint="Farben, Arten, Materialien oder Muster, mit Komma getrennt. Teile, die passen, schlagen wir nicht vor."><Input value={draft.neverTerms} placeholder="gelb, Rollkragen" onChange={(e) => set({ neverTerms: e.target.value })} /></Field>
      <Toggle label="Bewertungsfotos aufbewahren" hint="Ausgeschaltet bleibt nur die Beurteilung, das Foto wird nie gespeichert." checked={draft.storeRatingPhotos} onChange={(storeRatingPhotos) => set({ storeRatingPhotos })} />
      <div className="flex flex-wrap items-center gap-4">
        <Button look="primary" size="tall" busy={busy} onClick={save}>Speichern</Button>
        <div aria-live="polite">{note && <Message tone={note.ok ? "ok" : "error"}>{note.text}</Message>}</div>
      </div>
    </section>
  );
}
