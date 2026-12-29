"use client";
import { Download } from "lucide-react";
import { install, useInstallState } from "@/components/install-prompt";
import { Button } from "@/components/ui";
import { useT } from "@/i18n/client";

/** How OUTFITNOISE gets onto the home screen of this device, in the way that this browser allows. */
export function InstallSection() {
  const t = useT();
  const state = useInstallState();
  return (
    <section id="installieren" aria-labelledby="installieren-titel">
      <h2 id="installieren-titel">{t("settings.install.title")}</h2>
      <p className="mt-1 text-small text-muted">{t(`settings.install.${state}`)}</p>
      {state === "offered" && <Button className="mt-4" onClick={() => void install()}><Download aria-hidden className="size-5" />{t("settings.install.button")}</Button>}
    </section>
  );
}
