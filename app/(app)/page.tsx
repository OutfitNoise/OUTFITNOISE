import { DayScreen } from "@/components/today/day-screen";
import { FirstItem } from "@/components/wardrobe/first-item";
import { requirePageUser } from "@/lib/auth/session";
import { loadDayPage } from "@/lib/server/day-page";

export default async function Today({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  const day = (await searchParams).tag === "morgen" ? "tomorrow" : "today";
  const view = await loadDayPage((await requirePageUser()).id, day);
  if (view.itemCount === 0) return <FirstItem />;
  return <DayScreen key={`${day}-${view.day}-${view.itemCount}`} day={day} initial={view} />;
}
