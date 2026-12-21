"use client";
import { Plus, X } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";
import { Area, Button, Choice, cn, Field, IconButton, Input, Select, Toggle } from "@/components/ui";
import { COLORS } from "@/lib/domain/labels";
import type { Answer, Marks, Size } from "@/lib/domain/style-profile";
import { SIZE_KINDS, type Question } from "@/lib/domain/style-questions";

type Change = (answer: Answer | null) => void;
type Of<K extends Question["kind"]> = Extract<Question, { kind: K }>;

const HEX = new Map(COLORS);
const stripes = (angle: number) => `repeating-linear-gradient(${angle}deg, transparent 0 4px, var(--tile-foreground) 4px 6px)`;
const PATTERN: Record<string, CSSProperties> = {
  uni: {}, gestreift: { backgroundImage: stripes(90) }, kariert: { backgroundImage: `${stripes(0)}, ${stripes(90)}` },
  gepunktet: { backgroundImage: "radial-gradient(var(--tile-foreground) 25%, transparent 28%)", backgroundSize: "8px 8px" },
};
/** Width and length of the top, width of one leg. A drawing of cuts, not of bodies. */
const CUT: Record<string, [top: number, length: number, leg: number]> = {
  Slim: [12, 14, 4], Regular: [15, 14, 5.5], Straight: [15, 14, 6.5], Relaxed: [18, 15, 7], Oversized: [23, 18, 6], Baggy: [17, 14, 10], Cropped: [17, 9, 7], Tailored: [14, 15, 5],
};
function Cut({ name }: { name: string }) {
  if (!CUT[name]) return null;
  const [w, l, leg] = CUT[name];
  return (
    <svg aria-hidden viewBox="0 0 32 40" className="h-10 w-8 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round">
      <path d={`M${16 - w / 2} 3 h${w} l3 8 h-3 v${l - 8} h${-w} v${8 - l} h-3 z`} />
      <path d={`M${16 - leg} ${3 + l} h${leg * 2} v${34 - l} h${1 - leg} l-1 ${l - 28} l-1 ${28 - l} h${1 - leg} z`} />
    </svg>
  );
}
function Look({ look, name }: { look: Of<"marks">["look"]; name: string }) {
  if (look === "fit") return <Cut name={name} />;
  const style = look === "color" ? HEX.has(name) && { background: HEX.get(name) } : look === "pattern" && PATTERN[name];
  return style ? <span aria-hidden style={style} className="size-6 shrink-0 bg-tile ring-1 ring-inset ring-control" /> : null;
}

function OwnEntry({ label, onAdd }: { label: string; onAdd: (name: string) => void }) {
  const [text, setText] = useState("");
  const add = () => { if (text.trim()) onAdd(text.trim()); setText(""); };
  return (
    <div className="mt-2 flex max-w-sm gap-2">
      <Input aria-label={`${label}: eigener Eintrag`} placeholder="Eigener Eintrag" maxLength={40} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
      <IconButton label={`${label}: hinzufügen`} className="size-12 border border-control" onClick={add}><Plus aria-hidden className="size-5" /></IconButton>
    </div>
  );
}
const known = (options: readonly string[], name: string) => options.find((o) => o.toLocaleLowerCase("de") === name.toLocaleLowerCase("de")) ?? name;
const legend = "text-small font-medium text-secondary";
const chip = "relative inline-flex min-h-11 items-center gap-2 border border-control px-3 py-1 text-left font-condensed text-action font-semibold hover:bg-hover active:bg-active";
const chosen = "border-ink bg-ink text-background hover:bg-ink active:bg-ink";

function MarksInput({ q, value, onChange }: { q: Of<"marks">; value: Marks; onChange: Change }) {
  const [mark, setMark] = useState(q.marks[0][0]);
  const names = [...q.options, ...Object.keys(value).filter((name) => !q.options.includes(name))];
  function tap(name: string, added = false) {
    const next = { ...value };
    if (next[name] === mark && !added) delete next[name];
    else {
      if (mark === q.single) for (const other of Object.keys(next)) if (next[other] === mark) delete next[other];
      next[name] = mark;
    }
    onChange(next);
  }
  return (
    <div role="group" aria-label={q.label}>
      <Choice legend={q.label} options={q.marks.map(([m, label]) => ({ value: m, label }))} value={mark} onChange={setMark} />
      {names.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2 border-l border-line-strong pl-3">
          {names.map((name) => {
            const at = q.marks.findIndex(([m]) => m === value[name]);
            const word = q.marks[at]?.[1];
            const avoid = value[name] === "avoid";
            return (
              <li key={name}>
                <button type="button" aria-label={word ? `${name}, ${word}` : name} aria-pressed={at >= 0} onClick={() => tap(name)}
                  className={cn(chip, at === 0 && chosen, at > 0 && "border-ink", avoid && "text-muted")}>
                  <Look look={q.look} name={name} />
                  <span><span className={cn("block", avoid && "line-through")}>{name}</span>{" "}{word && <span className="block font-sans text-small font-normal">{word}</span>}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {q.own && <div className="pl-3"><OwnEntry label={q.label} onAdd={(name) => tap(known(names, q.look === "color" ? name.toLocaleLowerCase("de") : name), true)} /></div>}
    </div>
  );
}

function ManyInput({ q, value, onChange }: { q: Of<"many">; value: string[]; onChange: Change }) {
  const names = [...q.options, ...value.filter((name) => !q.options.includes(name))];
  return (
    <fieldset>
      <legend className={cn(legend, "mb-2")}>{q.label}</legend>
      <div className="flex flex-wrap gap-2">
        {names.map((name) => {
          const on = value.includes(name);
          return <button key={name} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((v) => v !== name) : [...value, name])} className={cn(chip, on && chosen)}><Look look="color" name={name} />{name}</button>;
        })}
      </div>
      {q.own && <OwnEntry label={q.label} onAdd={(name) => { const entry = known(names, name); if (!value.includes(entry)) onChange([...value, entry]); }} />}
    </fieldset>
  );
}

/** Five steps from little to much. Nothing is set until the person sets it, unlike a slider. */
function ScaleInput({ q, value, onChange }: { q: Of<"scale">; value: string | null; onChange: Change }) {
  const name = useId();
  return (
    <fieldset>
      <legend className={cn(legend, "mb-2")}>{q.label}</legend>
      <div className="flex max-w-md border border-control">
        {q.options.map(([v, label], i) => (
          <label key={v} className="relative h-12 flex-1 border-l border-control first:border-l-0 hover:bg-hover has-checked:bg-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
            <input type="radio" name={name} aria-label={label} checked={value === v} onChange={() => onChange(v)} className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
            <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-2 mx-auto w-1.5 bg-control peer-checked:bg-primary" style={{ height: 8 + i * 5 }} />
          </label>
        ))}
      </div>
      <p aria-hidden className="mt-2 text-small">{q.options.find(([v]) => v === value)?.[1] ?? <span className="text-muted">{q.options[0][1]} bis {q.options.at(-1)![1]}</span>}</p>
    </fieldset>
  );
}

const toNumber = (text: string) => Number(text.trim().replace(",", "."));
function NumberInput({ q, value, onChange }: { q: Of<"number">; value: number | null; onChange: Change }) {
  const [text, setText] = useState(value === null ? "" : String(value).replace(".", ","));
  const fits = (n: number) => n >= q.min && n <= q.max;
  const wrong = text.trim() !== "" && !fits(toNumber(text));
  return (
    <Field label={`${q.label} in ${q.unit}`} hint={wrong ? <span className="text-error">Bitte eine Zahl von {q.min} bis {q.max}.</span> : q.hint}>
      <Input inputMode="decimal" aria-invalid={wrong || undefined} className="max-w-32" value={text} onChange={(e) => {
        setText(e.target.value);
        if (!e.target.value.trim()) onChange(null);
        else if (fits(toNumber(e.target.value))) onChange(toNumber(e.target.value));
      }} />
    </Field>
  );
}

function SizesInput({ q, value, onChange }: { q: Of<"sizes">; value: Size[]; onChange: Change }) {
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
    <div role="group" aria-label={q.label} className="space-y-3">
      <div><p className={legend}>{q.label}</p>{q.hint && <p className="text-small text-muted">{q.hint}</p>}</div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {SIZE_KINDS.map((kind) => <Field key={kind} label={kind}><Input maxLength={20} value={usual[kind] ?? ""} onChange={(e) => save({ ...usual, [kind]: e.target.value }, brands)} /></Field>)}
      </div>
      {brands.map((b, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 border-l border-line-strong pl-3">
          <Select aria-label="Kategorie" className="w-auto min-w-36 flex-1" value={b.kind} onChange={(e) => edit(i, { kind: e.target.value })}>{SIZE_KINDS.map((k) => <option key={k}>{k}</option>)}</Select>
          <Input aria-label="Marke" placeholder="Marke" maxLength={40} className="w-auto min-w-28 flex-1" value={b.brand} onChange={(e) => edit(i, { brand: e.target.value })} />
          <Input aria-label="Größe" placeholder="Größe" maxLength={20} className="w-24" value={b.size} onChange={(e) => edit(i, { size: e.target.value })} />
          <IconButton label="Markengröße entfernen" onClick={() => save(usual, brands.filter((_, n) => n !== i))}><X aria-hidden className="size-5" /></IconButton>
        </div>
      ))}
      {brands.length < 30 && <Button size="small" onClick={() => setBrands([...brands, { kind: SIZE_KINDS[0], size: "", brand: "" }])}><Plus aria-hidden className="size-5" />Größe bei einer Marke</Button>}
    </div>
  );
}

export function QuestionInput({ q, value, onChange }: { q: Question; value: Answer | null; onChange: Change }) {
  switch (q.kind) {
    case "text": return <Field label={q.label} hint={q.hint}><Input maxLength={q.max} placeholder={q.placeholder} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} /></Field>;
    case "area": return <Field label={q.label} hint={q.hint}><Area maxLength={q.max} placeholder={q.placeholder} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} /></Field>;
    case "number": return <NumberInput q={q} value={value as number | null} onChange={onChange} />;
    case "toggle": return <Toggle label={q.label} hint={q.hint} checked={value === true} onChange={onChange} />;
    case "many": return <ManyInput q={q} value={(value as string[]) ?? []} onChange={onChange} />;
    case "marks": return <MarksInput q={q} value={(value as Marks) ?? {}} onChange={onChange} />;
    case "sizes": return <SizesInput q={q} value={(value as Size[]) ?? []} onChange={onChange} />;
    case "scale": return <ScaleInput q={q} value={value as string | null} onChange={onChange} />;
    case "one": return (
      <div>
        <Choice legend={q.label} options={q.options.map(([v, label]) => ({ value: v, label }))} value={value as string | null} onChange={onChange} />
        {/* The way to work always has a value, because the suggestions need one. */}
        {value && q.key !== "commute" && <button type="button" aria-label={`${q.label}: Angabe entfernen`} className="min-h-11 text-small text-muted underline underline-offset-4 hover:text-ink" onClick={() => onChange(null)}>Angabe entfernen</button>}
      </div>
    );
  }
}
