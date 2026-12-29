import type { ReactNode } from "react";
import { AddSheet } from "@/components/add-sheet";
import { Nav } from "@/components/nav";
import { TopBar } from "@/components/top-bar";
import { Localized } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { readAiSettings } from "@/lib/ai/credentials";
import { canSearch } from "@/lib/ai/search-dialect";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requirePageUser();
  const ai = await runAsUser(user.id, (tx) => readAiSettings(tx, user.id));
  const t = await getT();
  return (
    <Localized use={["common", "navigation", "vocabulary", "look", "day", "feedback", "products", "wardrobe"]}>
      <a href="#inhalt" className="fixed left-4 top-4 z-50 rounded-button bg-raised p-3 not-focus:sr-only">{t("navigation.skip")}</a>
      <TopBar />
      <main id="inhalt" className="lg:min-h-dvh lg:pl-60">{children}</main>
      <Nav userName={user.name} />
      <AddSheet canRead={!!ai?.visionModel} canSearch={canSearch(ai)} />
    </Localized>
  );
}
