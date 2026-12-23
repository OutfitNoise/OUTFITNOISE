"use client";
import { useState, type ReactNode } from "react";
import { Field, Input, Select } from "@/components/ui";
import { useT } from "@/i18n/client";

const OWN = "__own";

/** A plain list to choose from, with a last entry for a word that is not in it. Without a list only the text field is left. */
export function SelectOrOwn({ label, hint, options, value, onChange, empty, own, maxLength }: {
  label: string; hint?: ReactNode; options: readonly { value: string; label: string }[]; value: string; onChange: (value: string) => void;
  /** What an unset value is called. */ empty: string; /** What the entry for an own word is called. */ own: string; maxLength: number;
}) {
  const t = useT();
  const [typing, setTyping] = useState(false);
  const input = (more: object) => <Input autoComplete="off" autoCapitalize="none" maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} {...more} />;
  if (options.length === 0) return <Field label={label} hint={hint}>{input({})}</Field>;
  const foreign = typing || (value !== "" && !options.some((o) => o.value === value));
  return (
    <div>
      <Field label={label} hint={hint}>
        <Select value={foreign ? OWN : value} onChange={(e) => {
          setTyping(e.target.value === OWN);
          onChange(e.target.value === OWN ? "" : e.target.value);
        }}>
          <option value="">{empty}</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          <option value={OWN}>{own}</option>
        </Select>
      </Field>
      {foreign && input({ "aria-label": t("common.ownWord", { label }), placeholder: t("common.typeHere"), className: "mt-2", autoFocus: typing })}
    </div>
  );
}
