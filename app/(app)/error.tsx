"use client";
import { Button } from "@/components/ui";
import { useT } from "@/i18n/client";

export default function AppError({ reset }: { reset: () => void }) {
  const t = useT();
  return (
    <div className="page max-w-xl">
      <h1 className="ornament">{t("common.error.title")}</h1>
      <p className="mt-3 text-secondary">{t("common.error.text")}</p>
      <Button look="primary" size="tall" className="mt-6" onClick={reset}>{t("common.tryAgain")}</Button>
    </div>
  );
}
