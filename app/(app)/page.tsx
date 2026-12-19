import { Suspense } from "react";
import { DayScreen } from "@/components/today/day-screen";
import { Recent } from "@/components/today/recent";
import { FirstItem } from "@/components/wardrobe/first-item";
import { requirePageUser } from "@/lib/auth/session";
import { loadDayPage } from "@/lib/server/day-page";

export default async function Today({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  const day = (await searchParams).tag === "morgen" ? "tomorrow" : "today";
  const user = await requirePageUser();
  const view = await loadDayPage(user.id, day);
  if (view.itemCount === 0) return <FirstItem />;
  return (
    <>
      <DayScreen key={`${day}-${view.day}-${view.itemCount}`} day={day} initial={view} name={user.name.split(" ")[0]} />
      {/* On phones the confirm button floats above the navigation, so the page ends below both. */}
      <div className="page max-w-7xl space-y-10 max-lg:pb-[calc(var(--dock)+env(safe-area-inset-bottom)+6.5rem)]"><Suspense><Recent userId={user.id} /></Suspense></div>
    </>
  );
}
