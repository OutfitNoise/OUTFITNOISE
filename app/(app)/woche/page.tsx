import { FirstItem } from "@/components/wardrobe/first-item";
import { WeekScreen } from "@/components/week/week-screen";
import { Localized, titled } from "@/i18n/localized";
import { requirePageUser } from "@/lib/auth/session";
import { loadWeekPage } from "@/lib/server/week";

export const generateMetadata = titled("week");

export default async function Week() {
  const { id } = await requirePageUser();
  const view = await loadWeekPage(id);
  if (view.itemCount === 0) return <FirstItem />;
  return (
    <Localized use={["today", "week"]}>
      <WeekScreen key={view.days[0].day} initial={view} />
    </Localized>
  );
}
