"use client";
import { Plus, X } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";
import { Area, Button, Choice, cn, Field, IconButton, Input, PickSign, Select, Toggle } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import type { T } from "@/i18n/types";
import { COLORS } from "@/lib/domain/labels";
import { markLabel, optionLabel, questionHint, questionLabel, sizeKindLabel, type Answer, type Marks, type Size } from "@/lib/domain/style-profile";
import { SIZE_KINDS, type Question } from "@/lib/domain/style-questions";

type Change = (answer: Answer | null) => void;
type Of<K extends Question["kind"]> = Extract<Question, { kind: K }>;

const HEX = new Map(COLORS);
const stripes = (angle: number) => `repeating-linear-gradient(${angle}deg, transparent 0 4px, var(--image-foreground) 4px 6px)`;
const PATTERN: Record<string, CSSProperties> = {
  plain: {}, striped: { backgroundImage: stripes(90) }, checked: { backgroundImage: `${stripes(0)}, ${stripes(90)}` },
  color_block: { backgroundImage: "linear-gradient(90deg, var(--image-foreground) 50%, transparent 50%)" }, gradient: { backgroundImage: "linear-gradient(var(--image-foreground), transparent)" },
  dotted: { backgroundImage: "radial-gradient(var(--image-foreground) 25%, transparent 28%)", backgroundSize: "8px 8px" },
};
/** Half the width and the length of a top. Drawings of cuts, not of bodies. */
const TOP_CUT: Record<string, [half: number, length: number]> = {
  Slim: [6.5, 20], Regular: [8, 20], Relaxed: [9.5, 21], Oversized: [12, 24], Boxy: [11.5, 17], Cropped: [8.5, 13], Longline: [8, 28], Tailored: [7.5, 21],
};
/** Half the width of a leg at the thigh and at the hem, and its length. */
const LEG_CUT: Record<string, [thigh: number, hem: number, length: number]> = {
  Skinny: [2.5, 1.5, 32], Slim: [3, 2.25, 32], Straight: [3.5, 3.5, 32], Regular: [3.75, 3, 32], Relaxed: [4.5, 4, 32], Wide: [5, 6, 32], Baggy: [6, 5.5, 33], Tapered: [5, 2.25, 31], Flared: [3, 6, 33], Cropped: [3.75, 3.25, 23], Tailored: [3.5, 2.75, 31],
};
function Cut({ look, name }: { look: "fitTop" | "fitBottom"; name: string }) {
  let path = "";
  if (look === "fitTop" && TOP_CUT[name]) {
    const [w, l] = TOP_CUT[name];
    path = `M12 4 L${16 - w} 6 L${11 - w} 15 L${15 - w} 17 L${16 - w} 14 V${4 + l} H${16 + w} V14 L${17 + w} 17 L${21 + w} 15 L${16 + w} 6 L20 4 Q16 8 12 4 Z`;
  } else if (look === "fitBottom" && LEG_CUT[name]) {
    const [thigh, hem, l] = LEG_CUT[name];
    const [left, right, end] = [16 - thigh - 0.5, 16 + thigh + 0.5, 4 + l];
    path = `M10 4 H22 L${right + thigh} 14 L${right + hem} ${end} H${right - hem} L16 15 L${left + hem} ${end} H${left - hem} L${left - thigh} 14 Z`;
  }
  return path ? <svg aria-hidden viewBox="0 0 32 40" className="h-10 w-8 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round"><path d={path} /></svg> : null;
}
function Look({ look, name }: { look: Of<"marks">["look"]; name: string }) {
  if (look === "fitTop" || look === "fitBottom") return <Cut look={look} name={name} />;
  const style = look === "color" ? HEX.has(name) && { background: HEX.get(name) } : look === "pattern" && PATTERN[name];
  return style ? <span aria-hidden style={style} className="size-6 shrink-0 rounded-[min(var(--radius-badge),0.375rem)] bg-tile ring-1 ring-inset ring-control" /> : null;
}

function OwnEntry({ label, onAdd }: { label: string; onAdd: (name: string) => void }) {
  const t = useT();
  const [text, setText] = useState("");
  const add = () => { if (text.trim()) onAdd(text.trim()); setText(""); };
  return (
    <div className="mt-2 flex max-w-sm gap-2">
      <Input aria-label={t("styleProfile.input.ownEntryFor", { label })} placeholder={t("styleProfile.input.ownEntry")} maxLength={40} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
      <IconButton label={t("styleProfile.input.add", { label })} className="size-12 rounded-input border border-control" onClick={add}><Plus aria-hidden className="size-5" /></IconButton>
    </div>
  );
}
const low = (s: string) => s.toLocaleLowerCase("de");
/** The option somebody means who types its name, otherwise the own word. */
const known = (t: T, q: Question, options: readonly string[], name: string) => options.find((o) => low(o) === low(name) || low(optionLabel(t, q, o)) === low(name)) ?? name;
const legend = "text-small font-medium text-secondary";
const chip = "relative inline-flex min-h-11 items-center gap-2 rounded-button border border-control px-3 py-1 text-left type-label text-action hyphens-auto wrap-anywhere hover:bg-hover active:bg-active";
const chosen = "border-selected bg-selected text-on-selected hover:bg-selected active:bg-selected";

/** Name of a question, how many answers it takes and what they are good for. */
function About({ q, many }: { q: Question; many: boolean }) {
  const t = useT();
  const hint = questionHint(t, q);
  return (
    <>
      <span className="block text-body font-medium text-ink">{questionLabel(t, q)}</span>
      <span className="block text-small font-normal text-muted">{hint} {t(many ? "styleProfile.input.several" : "styleProfile.input.single")}</span>
    </>
  );
}

function MarksInput({ q, value, onChange }: { q: Of<"marks">; value: Marks; onChange: Change }) {
  const t = useT();
  const label = questionLabel(t, q);
  const [mark, setMark] = useState(q.marks[0]);
  const names = [...q.options, ...Object.keys(value).filter((name) => !q.options.includes(name))];
  function tap(name: string, added = false) {
    const next = { ...value };
    if (next[name] === mark && !added) delete next[name];
    else next[name] = mark;
    onChange(next);
  }
  return (
    <div role="group" aria-label={label}>
      <div className="mb-3"><About q={q} many /></div>
      <Choice legend={t("styleProfile.input.first")} options={q.marks.map((m) => ({ value: m, label: markLabel(t, q, m) }))} value={mark} onChange={setMark} />
      <p className="mt-4 text-small font-medium text-secondary">{t(names.length ? "styleProfile.input.then" : "styleProfile.input.thenOwn", { mark: markLabel(t, q, mark) })}</p>
      {names.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2 border-l border-line-strong pl-3">
          {names.map((name) => {
            const at = q.marks.indexOf(value[name]);
            const word = at >= 0 && markLabel(t, q, value[name]);
            const shown = optionLabel(t, q, name);
            const avoid = value[name] === "avoid";
            return (
              <li key={name}>
                <button type="button" aria-label={word ? t("styleProfile.input.marked", { name: shown, mark: word }) : shown} aria-pressed={at >= 0} onClick={() => tap(name)}
                  className={cn(chip, at === 0 && chosen, at > 0 && "border-selected bg-active", avoid && "text-muted")}>
                  <PickSign many on={at >= 0} />
                  <Look look={q.look} name={name} />
                  <span><span className={cn("block", avoid && "line-through")}>{shown}</span>{" "}{word && <span className="block font-body text-small font-normal">{word}</span>}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {q.own && <div className="pl-3"><OwnEntry label={label} onAdd={(name) => tap(known(t, q, names, q.look === "color" ? low(name) : name), true)} /></div>}
    </div>
  );
}

function ManyInput({ q, value, onChange }: { q: Of<"many">; value: string[]; onChange: Change }) {
  const t = useT();
  const names = [...q.options, ...value.filter((name) => !q.options.includes(name))];
  return (
    <fieldset>
      <legend className="mb-2"><About q={q} many /></legend>
      <div className="flex flex-wrap gap-2">
        {names.map((name) => {
          const on = value.includes(name);
          return <button key={name} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((v) => v !== name) : [...value, name])} className={cn(chip, on && chosen)}><PickSign many on={on} />{q.words === "colors" && <Look look="color" name={name} />}{optionLabel(t, q, name)}</button>;
        })}
      </div>
      {q.own && <OwnEntry label={questionLabel(t, q)} onAdd={(name) => { const entry = known(t, q, names, name); if (!value.includes(entry)) onChange([...value, entry]); }} />}
    </fieldset>
  );
}

/** Five steps from little to much. Nothing is set until the person sets it, unlike a slider. */
function ScaleInput({ q, value, onChange }: { q: Of<"scale">; value: string | null; onChange: Change }) {
  const t = useT();
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2"><About q={q} many={false} /></legend>
      <div className="flex max-w-md overflow-clip rounded-input border border-control">
        {q.options.map((v, i) => (
          <label key={v} className="relative h-12 flex-1 border-l border-control first:border-l-0 hover:bg-hover has-checked:bg-selected has-focus-visible:focus-ring">
            <input type="radio" name={name} aria-label={optionLabel(t, q, v)} checked={value === v} onChange={() => onChange(v)} className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
            <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-2 mx-auto w-1.5 bg-control peer-checked:bg-primary" style={{ height: 8 + i * 5 }} />
          </label>
        ))}
      </div>
      <p aria-hidden className="mt-2 text-small">{value !== null && q.options.includes(value) ? optionLabel(t, q, value) : <span className="text-muted">{t("styleProfile.input.scale", { from: optionLabel(t, q, q.options[0]), to: optionLabel(t, q, q.options.at(-1)!) })}</span>}</p>
    </fieldset>
  );
}

const toNumber = (text: string) => Number(text.trim().replace(",", "."));
function NumberInput({ q, value, onChange }: { q: Of<"number">; value: number | null; onChange: Change }) {
  const t = useT();
  const format = useFormat();
  // Typed in the person's unit, checked and stored in centimetres, kilograms or euros.
  const shown = (stored: number) => (q.unit === "eur" ? { value: stored, unit: "€" } : format.measure(stored, q.unit));
  const plain = (n: number) => format.number(n, { useGrouping: false, maximumFractionDigits: 2 });
  const stored = (typed: string) => (q.unit === "eur" ? toNumber(typed) : format.fromMeasure(toNumber(typed), q.unit));
  const [text, setText] = useState(value === null ? "" : plain(shown(value).value));
  const fits = (n: number) => n >= q.min && n <= q.max;
  const wrong = text.trim() !== "" && !fits(stored(text));
  return (
    <Field label={t("styleProfile.input.inUnit", { label: questionLabel(t, q), unit: shown(0).unit })} hint={wrong ? <span className="text-error">{t("styleProfile.input.range", { min: plain(shown(q.min).value), max: plain(shown(q.max).value) })}</span> : questionHint(t, q)}>
      <Input inputMode="decimal" aria-invalid={wrong || undefined} className="max-w-32" value={text} onChange={(e) => {
        setText(e.target.value);
        if (!e.target.value.trim()) onChange(null);
        else if (fits(stored(e.target.value))) onChange(stored(e.target.value));
      }} />
    </Field>
  );
}

function SizesInput({ q, value, onChange }: { q: Of<"sizes">; value: Size[]; onChange: Change }) {
  const t = useT();
  const [label, hint] = [questionLabel(t, q), questionHint(t, q)];
  // Unfinished rows stay here until they say something.
  const [brands, setBrands] = useState(() => value.filter((s) => s.brand));
  const [usual, setUsual] = useState(() => Object.fromEntries(value.filter((s) => !s.brand).map((s) => [s.kind, s.size])));
  function save(nextUsual: Record<string, string>, nextBrands: Size[]) {
    setUsual(nextUsual);
    setBrands(nextBrands);
    onChange([...SIZE_KINDS.flatMap((kind) => (nextUsual[kind]?.trim() ? [{ kind, size: nextUsual[kind], brand: "" }] : [])), ...nextBrands.filter((b) => b.brand.trim() && b.size.trim())]);
  }
  const edit = (i: number, change: Partial<Size>) => save(usual, brands.map((b, n) => (n === i ? { ...b, ...change } : b)));
  return (
    <div role="group" aria-label={label} className="space-y-3">
      <div><p className={legend}>{label}</p>{hint && <p className="text-small text-muted">{hint}</p>}</div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {SIZE_KINDS.map((kind) => <Field key={kind} label={sizeKindLabel(t, kind)}><Input maxLength={20} value={usual[kind] ?? ""} onChange={(e) => save({ ...usual, [kind]: e.target.value }, brands)} /></Field>)}
      </div>
      {brands.map((b, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 border-l border-line-strong pl-3">
          <Select aria-label={t("styleProfile.input.category")} className="w-auto min-w-[min(9rem,100%)] flex-1" value={b.kind} onChange={(e) => edit(i, { kind: e.target.value })}>{SIZE_KINDS.map((k) => <option key={k} value={k}>{sizeKindLabel(t, k)}</option>)}</Select>
          <Input aria-label={t("styleProfile.input.brand")} placeholder={t("styleProfile.input.brand")} maxLength={40} className="w-auto min-w-28 flex-1" value={b.brand} onChange={(e) => edit(i, { brand: e.target.value })} />
          <Input aria-label={t("styleProfile.input.size")} placeholder={t("styleProfile.input.size")} maxLength={20} className="w-24" value={b.size} onChange={(e) => edit(i, { size: e.target.value })} />
          <IconButton label={t("styleProfile.input.removeSize")} onClick={() => save(usual, brands.filter((_, n) => n !== i))}><X aria-hidden className="size-5" /></IconButton>
        </div>
      ))}
      {brands.length < 30 && <Button size="small" onClick={() => setBrands([...brands, { kind: SIZE_KINDS[0], size: "", brand: "" }])}><Plus aria-hidden className="size-5" />{t("styleProfile.input.addSize")}</Button>}
    </div>
  );
}

export function QuestionInput({ q, value, onChange }: { q: Question; value: Answer | null; onChange: Change }) {
  const t = useT();
  const [label, hint, placeholder] = [questionLabel(t, q), questionHint(t, q), questionHint(t, q, "placeholder")];
  switch (q.kind) {
    case "text": return <Field label={label} hint={hint}><Input maxLength={q.max} placeholder={placeholder} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} /></Field>;
    case "area": return <Field label={label} hint={hint}><Area maxLength={q.max} placeholder={placeholder} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} /></Field>;
    case "number": return <NumberInput q={q} value={value as number | null} onChange={onChange} />;
    case "toggle": return <Toggle label={label} hint={hint} checked={value === true} onChange={onChange} />;
    case "many": return <ManyInput q={q} value={(value as string[]) ?? []} onChange={onChange} />;
    case "marks": return <MarksInput q={q} value={(value as Marks) ?? {}} onChange={onChange} />;
    case "sizes": return <SizesInput q={q} value={(value as Size[]) ?? []} onChange={onChange} />;
    case "scale": return <ScaleInput q={q} value={value as string | null} onChange={onChange} />;
    case "one": return (
      <div>
        <Choice legend={<About q={q} many={false} />} options={q.options.map((v) => ({ value: v, label: optionLabel(t, q, v) }))} value={value as string | null} onChange={onChange} />
        {/* The way to work always has a value, because the suggestions need one. */}
        {value && q.key !== "commute" && <button type="button" aria-label={t("styleProfile.input.clearFor", { label })} className="min-h-11 text-small text-muted underline underline-offset-4 hover:text-ink" onClick={() => onChange(null)}>{t("styleProfile.input.clear")}</button>}
      </div>
    );
  }
}
