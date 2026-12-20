"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { clearStyleAction } from "@/app/actions/style";
import { Button, Message, Sheet } from "@/components/ui";

export function ClearStyle() {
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
      <Button look="plain" className="-ml-4 mt-10 text-error" onClick={() => setOpen(true)}>Stilprofil löschen</Button>
      <Sheet open={open} onOpenChange={setOpen} title="Stilprofil löschen?" description="Alle Antworten verschwinden. Dein Closet, dein Alltag und Noise AI Memory bleiben."
        footer={<div className="flex gap-3"><Button className="flex-1" onClick={() => setOpen(false)}>Behalten</Button><Button look="danger" className="flex-1" busy={busy} disabled={busy} onClick={clear}>Löschen</Button></div>}>
        {failed && <Message tone="error">Keine Verbindung. Es wurde nichts gelöscht.</Message>}
      </Sheet>
    </>
  );
}
