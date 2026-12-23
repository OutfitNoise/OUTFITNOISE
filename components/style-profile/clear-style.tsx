"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { clearStyleAction } from "@/app/actions/style";
import { Button, Message, Sheet } from "@/components/ui";
import { useT } from "@/i18n/client";

export function ClearStyle() {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  const clear = () => start(async () => {
    const ok = await clearStyleAction().then(() => true, () => false);
    setFailed(!ok);
    if (ok) { setOpen(false); router.refresh(); }
  });
  return (
    <>
      <Button look="plain" className="-ml-4 mt-10 text-error" onClick={() => setOpen(true)}>{t("styleProfile.page.delete")}</Button>
      <Sheet open={open} onOpenChange={setOpen} title={t("styleProfile.page.deleteTitle")} description={t("styleProfile.page.deleteText")}
        footer={<div className="flex gap-3"><Button className="flex-1" onClick={() => setOpen(false)}>{t("common.keep")}</Button><Button look="danger" className="flex-1" busy={busy} disabled={busy} onClick={clear}>{t("common.delete")}</Button></div>}>
        {failed && <Message tone="error">{t("common.offline.deleted")}</Message>}
      </Sheet>
    </>
  );
}
