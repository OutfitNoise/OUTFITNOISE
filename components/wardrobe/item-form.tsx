"use client";
import { useState, useTransition } from "react";
import { updateItemAction } from "@/app/actions/wardrobe";
import { Button, Message } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import type { ItemCategory } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { ItemFields, itemValues, toEdit, type ItemValues } from "./item-fields";

export function ItemForm({ item, onSaved }: { item: WardrobeItem; onSaved: () => void }) {
  const t = useT();
  const format = useFormat();
  // Only what was changed is kept here, so a finished analysis still fills the untouched fields.
  const [changes, setChanges] = useState<Partial<ItemValues>>({});
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const values = { ...itemValues(format, item), ...changes };
  const save = () => start(async () => {
    const result = await updateItemAction(item.id, { ...toEdit(values), category: values.category as ItemCategory }).catch(() => ({ ok: false, text: t("common.offline.inputKept") }));
    if (result.ok) onSaved();
    else setError(result.text ?? t("common.failedAgain"));
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-6">
      <ItemFields values={values} set={(change) => setChanges((before) => ({ ...before, ...change }))} certainty={item.provenance} />
      {error && <Message tone="error">{error}</Message>}
      <Button type="submit" look="primary" size="tall" busy={busy} className="w-full">{t("common.save")}</Button>
    </form>
  );
}
