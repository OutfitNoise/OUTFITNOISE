"use client";
import { AudioLines, CalendarHeart, CalendarPlus, Images, Layers, Link2, Luggage, ScanLine, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, type MouseEvent } from "react";
import { ActionRow } from "@/components/action-row";
import { Sheet } from "@/components/ui";
import { setAddress, useQuery } from "@/components/use-query";
import { Upload } from "@/components/wardrobe/upload";
import { useT } from "@/i18n/client";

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
  setAddress("push", here("1"));
}
function close() {
  if (pushed) window.history.back(); else setAddress("replace", here(null));
  pushed = false;
}

export function AddSheet({ canRead, canSearch }: { /** An AI provider that understands pictures is set up. */ canRead: boolean; /** It can search the web, and the person wants that. */ canSearch: boolean }) {
  const t = useT();
  const open = useQuery().get("neu") === "1";
  useEffect(() => {
    if (open) return;
    pushed = false;
    // Only on the same page: after a link inside the sheet the new page decides about the focus.
    if (opener?.element.isConnected && opener.path === window.location.pathname) opener.element.focus();
    opener = null;
  }, [open]);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()} title={t("navigation.addSheet.title")} description={t("navigation.addSheet.description")}>
      <Upload onDone={close} />
      <div className="mt-5 border-t border-line">
        {canRead
          ? <ActionRow replace href="/schrank?neu=outfit" Icon={ScanLine} title={t("navigation.addSheet.scan")} text={t("navigation.addSheet.scanText")} />
          : <p className="border-b border-line py-4 text-small text-muted">{t.rich("navigation.addSheet.needsAi", { link: (text) => <Link href="/einstellungen#ki" replace className="link">{text}</Link> })}</p>}
        <ActionRow replace href="/schrank?neu=link" Icon={Link2} title={t("navigation.addSheet.link")} text={t("navigation.addSheet.linkText")} />
        {canSearch && <ActionRow replace href="/schrank?neu=suche" Icon={Search} title={t("navigation.addSheet.search")} text={t("navigation.addSheet.searchText")} />}
        <ActionRow replace href="/outfits/neu" Icon={Layers} title={t("navigation.addSheet.build")} text={t("navigation.addSheet.buildText")} />
        {canRead && <ActionRow replace href="/outfits/nachbauen" Icon={Images} title={t("navigation.addSheet.recreate")} text={t("navigation.addSheet.recreateText")} />}
        <ActionRow replace href="/outfits/kritik" Icon={AudioLines} title={t("navigation.addSheet.rate")} text={t("navigation.addSheet.rateText")} />
        <ActionRow replace href="/?tag=morgen" Icon={CalendarPlus} title={t("navigation.addSheet.tomorrow")} text={t("navigation.addSheet.tomorrowText")} />
        <ActionRow replace href="/spaeter?neu=termin" Icon={CalendarHeart} title={t("navigation.addSheet.event")} text={t("navigation.addSheet.eventText")} />
        <ActionRow replace href="/spaeter?neu=reise" Icon={Luggage} title={t("navigation.addSheet.trip")} text={t("navigation.addSheet.tripText")} />
      </div>
    </Sheet>
  );
}
