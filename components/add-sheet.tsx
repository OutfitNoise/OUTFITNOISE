"use client";
import { AudioLines, CalendarPlus, Layers, Link2, ScanLine, Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, type MouseEvent } from "react";
import { ActionRow } from "@/components/action-row";
import { Sheet } from "@/components/ui";
import { Upload } from "@/components/wardrobe/upload";

const here = (neu: string | null) => {
  const next = new URLSearchParams(window.location.search);
  if (neu) next.set("neu", neu); else next.delete("neu");
  return `${window.location.pathname}${next.size ? `?${next}` : ""}`;
};
let pushed = false;
/** The control that opened the sheet. The dialog has no trigger of its own, so it gets the focus back from here. */
let opener: { element: HTMLElement; path: string } | null = null;
/** The sheet lives in the address, so the back gesture of the phone closes it. */
export function openAddSheet(event: MouseEvent<HTMLElement>) {
  if (new URLSearchParams(window.location.search).get("neu") === "1") return;
  // From the event, not document.activeElement: Safari does not focus a button that is clicked.
  opener = { element: event.currentTarget, path: window.location.pathname };
  pushed = true;
  window.history.pushState(null, "", here("1"));
}
function close() {
  if (pushed) window.history.back(); else window.history.replaceState(null, "", here(null));
  pushed = false;
}

export function AddSheet({ canRead, canSearch }: { /** An AI provider that understands pictures is set up. */ canRead: boolean; /** It can search the web, and the person wants that. */ canSearch: boolean }) {
  const open = useSearchParams().get("neu") === "1";
  useEffect(() => {
    if (open) return;
    pushed = false;
    // Only on the same page: after a link inside the sheet the new page decides about the focus.
    if (opener?.element.isConnected && opener.path === window.location.pathname) opener.element.focus();
    opener = null;
  }, [open]);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()} title="Neu" description="Für ein Teil genügen ein Foto und die Kategorie.">
      <Upload onDone={close} />
      <div className="mt-5 border-t border-line">
        {canRead
          ? <ActionRow replace href="/schrank?neu=outfit" Icon={ScanLine} title="Alle Teile aus einem Outfit-Foto" text="Ein Foto, mehrere neue Einträge" />
          : <p className="border-b border-line py-4 text-small text-muted">Mit einem <Link href="/einstellungen#ki" replace className="link">eigenen KI-Anbieter</Link> liest OUTFITNOISE auch alle Teile aus einem Outfit-Foto.</p>}
        <ActionRow replace href="/schrank?neu=link" Icon={Link2} title="Teil aus einem Shop-Link" text="Bild und Daten von der Produktseite" />
        {canSearch && <ActionRow replace href="/schrank?neu=suche" Icon={Search} title="Produkt online suchen" text="Mit Marke, Aufdruck oder Namen" />}
        <ActionRow replace href="/outfits/neu" Icon={Layers} title="Outfit zusammenstellen" text="Aus deinen eigenen Teilen" />
        <ActionRow replace href="/outfits/kritik" Icon={AudioLines} title="Outfit beurteilen" text="Noise AI schaut auf dein Foto" />
        <ActionRow replace href="/?tag=morgen" Icon={CalendarPlus} title="Look für morgen" text="Heute Abend schon festlegen" />
      </div>
    </Sheet>
  );
}
