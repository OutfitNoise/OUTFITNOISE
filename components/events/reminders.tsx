"use client";
import { BellRing } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setAvailabilityAction } from "@/app/actions/wardrobe";
import { Button, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { Reminder } from "@/lib/server/events";

/** What the looks of the next events still lack. A line goes as soon as the piece is back. */
export function Reminders({ list }: { list: Reminder[] }) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState(false);
  if (list.length === 0) return null;
  const isBack = (itemId: string) => start(async () => {
    const ok = await setAvailabilityAction(itemId, "available").then(() => true, () => false);
    setFailed(!ok);
    if (ok) router.refresh();
  });
  return (
    <ul className="my-3 max-w-prose divide-y divide-line border-y border-line-strong">
      {list.map(({ day, href, text, release }) => (
        <li key={day} className="py-3">
          <p><BellRing aria-hidden className="-mt-0.5 mr-1.5 inline size-4" />{text}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-4">
            {release && <Button size="small" disabled={busy} onClick={() => isBack(release.itemId)}>{release.button}</Button>}
            <Link href={href} className="link inline-flex min-h-11 items-center">{t("today.event.open")}</Link>
          </div>
        </li>
      ))}
      {failed && <li><Message tone="error">{t("common.offline.unchanged")}</Message></li>}
    </ul>
  );
}
