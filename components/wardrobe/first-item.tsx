"use client";
import { useRouter } from "next/navigation";
import { useT } from "@/i18n/client";
import { Upload } from "./upload";

export function FirstItem() {
  const t = useT();
  const router = useRouter();
  return (
    <div className="page flex min-h-[80dvh] max-w-xl flex-col justify-center">
      <h1 className="ornament">{t("wardrobe.first.title")}</h1>
      <p className="mb-8 mt-3 text-secondary">{t("wardrobe.first.text")}</p>
      <Upload onDone={() => router.refresh()} doneLabel={t("common.next")} />
    </div>
  );
}
