import Link from "next/link";
import { buttonStyle } from "@/components/style";
import { getT } from "@/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return (
    <main className="mx-auto max-w-xl px-4 py-20">
      <p className="meta text-muted">404</p>
      <h1 className="ornament">{t("common.notFound.title")}</h1>
      <Link href="/" className={buttonStyle({ look: "primary", size: "tall", className: "mt-6" })}>{t("common.notFound.back")}</Link>
    </main>
  );
}
