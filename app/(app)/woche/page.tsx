import { Reminders } from "@/components/events/reminders";
import { FirstItem } from "@/components/wardrobe/first-item";
import { WeekScreen } from "@/components/week/week-screen";
import { Localized, titled } from "@/i18n/localized";
import { requirePageUser } from "@/lib/auth/session";
import { loadReminders } from "@/lib/server/events";
import { loadWeekPage } from "@/lib/server/week";

export const generateMetadata = titled("week");

export default async function Week() {
  const { id } = await requirePageUser();
  const [view, reminders] = await Promise.all([loadWeekPage(id), loadReminders(id)]);
  if (view.itemCount === 0) return <FirstItem />;
  return (
    <Localized use={["today", "week"]}>
      {/* A piece that is back changes the reminders and what the days say about it. */}
      <WeekScreen key={`${view.days[0].day} ${reminders.map((r) => r.text).join()}`} initial={view}><Reminders list={reminders} /></WeekScreen>
    </Localized>
  );
}
