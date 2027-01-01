"use client";
import { AudioLines, Images, Link2, Plus, ScanLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { claimShared } from "@/components/shared-content";
import { Button, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { sharedLink } from "@/lib/domain/share";
import { Upload } from "./upload";

type Arrived = { photos: File[]; urls: string[]; link: string | null };

/** What another app sent through the share menu. Nothing is saved and nothing goes to an AI provider before the person chooses. */
export function SharedContent({ canRead, scanOpen, onLink, onScan, onRecreate, onRate, onDone }: {
  /** An AI provider that understands pictures is set up. */ canRead: boolean; /** Pieces of an earlier outfit photo still wait for a decision. A new photo would replace them. */ scanOpen: boolean;
  onLink: (link: string) => void; onScan: (photo: File) => void; onRecreate: (photo: File) => void; onRate: (photo: File) => void; onDone: () => void;
}) {
  const t = useT();
  const [arrived, setArrived] = useState<Arrived | null>(null);
  const [asPieces, setAsPieces] = useState(false);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void claimShared().then((shared) => {
      const link = sharedLink(shared?.words ?? "");
      const photos = shared?.photos ?? [];
      if (link && !photos.length) return onLink(link);
      urls.current = photos.map((photo) => URL.createObjectURL(photo));
      setArrived({ photos, link, urls: urls.current });
    });
  });
  if (!arrived) return <p role="status" className="text-muted">{t("wardrobe.shared.waiting")}</p>;
  const { photos, link } = arrived;
  if (!photos.length) return <div className="space-y-5"><Message tone="warn">{t("wardrobe.shared.nothing")}</Message><Upload onDone={onDone} /></div>;
  const only = photos.length === 1 ? photos[0] : null;
  if (asPieces || (!link && !(only && canRead))) return <Upload given={photos} onDone={onDone} />;
  return (
    <div className="space-y-5">
      <div className="flex justify-center gap-2 overflow-hidden">
        {arrived.urls.slice(0, 3).map((url) => <img key={url} src={url} alt={t("wardrobe.photo.yours")} className="max-h-72 min-w-0 rounded-image object-contain" />)}
      </div>
      <div className="grid gap-3">
        <Button look="primary" size="tall" onClick={() => setAsPieces(true)}><Plus aria-hidden className="size-5" />{t("wardrobe.shared.pieces", { count: photos.length })}</Button>
        {only && canRead && !scanOpen && <Button size="tall" onClick={() => onScan(only)}><ScanLine aria-hidden className="size-5" />{t("navigation.addSheet.scan")}</Button>}
        {only && canRead && <Button size="tall" onClick={() => onRecreate(only)}><Images aria-hidden className="size-5" />{t("navigation.addSheet.recreate")}</Button>}
        {only && canRead && <Button size="tall" onClick={() => onRate(only)}><AudioLines aria-hidden className="size-5" />{t("navigation.addSheet.rate")}</Button>}
        {link && <Button size="tall" onClick={() => onLink(link)}><Link2 aria-hidden className="size-5" />{t("navigation.addSheet.link")}</Button>}
      </div>
      {only && canRead && scanOpen && <p className="text-small text-muted">{t("wardrobe.shared.scanOpen")}</p>}
    </div>
  );
}
