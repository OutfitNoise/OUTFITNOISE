"use client";
import { CalendarHeart, Luggage, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { planWeekAction, saveUsualWeekAction } from "@/app/actions/week";
import { DayNav } from "@/components/today/day-nav";
import { Button, buttonStyle, Field, Message, Select, Sheet } from "@/components/ui";
import { DayCards, DaySheets } from "@/components/week/day-cards";
import { usePlan } from "@/components/week/use-plan";
import { useFormat, useT } from "@/i18n/client";
import { OCCASION_IDS, occasionLabel, type OccasionId } from "@/lib/domain/day";
import type { WeekView } from "@/lib/server/week";

/** `children`: what the person should know before they plan, below the title. */
export function WeekScreen({ initial, children }: { initial: WeekView; children?: ReactNode }) {
  const t = useT();
  const format = useFormat();
  const plan = usePlan(initial);
  const { view, busy, notice, ready, change } = plan;
  const [usualOpen, setUsualOpen] = useState(false);
  const { days } = view;
  const open = days.filter((d) => d.state === "open").length;
  const planned = days.some((d) => d.state === "planned");

  return (
    <div data-ready={ready || undefined} className="page max-w-7xl lg:pt-10">
      <header>
        <p className="meta truncate text-muted">{format.shortMonthDay(days[0].day)} – {format.shortMonthDay(days[days.length - 1].day)}</p>
        <DayNav current="week" />
        {open === days.length && <p className="max-w-prose text-secondary">{t("week.intro")}</p>}
        {!view.located && <p className="text-small text-muted">{t("week.noPlace")} <Link href="/einstellungen" className="link inline-flex py-1">{t("week.setPlace")}</Link></p>}
        {children}
        <div className="mt-4 flex flex-wrap gap-3">
          {open > 0 && <Button look="primary" size="tall" busy={busy === "plan"} disabled={busy !== null} onClick={() => void change("plan", () => planWeekAction(false))}>{t(open === days.length ? "week.plan" : "week.fill")}</Button>}
          {planned && <Button size="tall" busy={busy === "again"} disabled={busy !== null} onClick={() => void change("again", () => planWeekAction(true))}>{busy !== "again" && <RefreshCw aria-hidden className="size-4" />}{t("week.again")}</Button>}
          {view.byAi && (open > 0 || planned) && <Button size="tall" busy={busy === "ai"} disabled={busy !== null} onClick={() => void plan.compose()}>{busy !== "ai" && <Sparkles aria-hidden className="size-4" />}{t("week.ai.plan")}</Button>}
          <Link href="/reisen" className={buttonStyle({ size: "tall" })}><Luggage aria-hidden className="size-4" />{t("navigation.trips")}</Link>
          <Link href="/termine" className={buttonStyle({ size: "tall" })}><CalendarHeart aria-hidden className="size-4" />{t("navigation.events")}</Link>
        </div>
        {view.byAi && (open > 0 || planned) && <p className="mt-2 max-w-prose text-small text-muted">{t("week.ai.text")}</p>}
        <div className="mt-3 min-h-6" aria-live="polite">{(busy === "plan" || busy === "again" || busy === "ai") && <p className="text-small text-muted">{t(busy === "ai" ? "week.ai.planning" : "week.planning")}</p>}{notice && <Message tone={notice.error ? "error" : "ok"}>{notice.text}</Message>}</div>
      </header>

      <DayCards plan={plan} className="mt-2 grid-cols-4 lg:mt-4">
        <li className="border-t border-line pt-5 lg:pt-3">
          <h2 className="text-sub">{t("week.usual.title")}</h2>
          {view.hasUsual
            ? <dl className="mt-3 text-small">{view.usual.map((occasion, i) => <div key={i} className="flex flex-wrap gap-x-4"><dt className="w-24 text-muted">{format.weekday(`2024-01-0${i + 1}`)}</dt><dd>{occasionLabel(t, occasion)}</dd></div>)}</dl>
            : <p className="mt-2 text-small text-secondary">{t("week.usual.text")}</p>}
          <Button size="small" className="mt-4" disabled={busy !== null} busy={busy === "usual"} onClick={() => setUsualOpen(true)}>{t(view.hasUsual ? "week.usual.change" : "week.usual.set")}</Button>
        </li>
      </DayCards>
      <DaySheets plan={plan} />
      {usualOpen && <UsualSheet view={view} onClose={() => setUsualOpen(false)} onSave={(occasions) => { setUsualOpen(false); void change("usual", () => saveUsualWeekAction(occasions)); }} />}
    </div>
  );
}

function UsualSheet({ view, onClose, onSave }: { view: WeekView; onClose: () => void; onSave: (occasions: OccasionId[]) => void }) {
  const t = useT();
  const format = useFormat();
  const [usual, setUsual] = useState(view.usual);
  return (
    <Sheet open onOpenChange={onClose} title={t("week.usual.title")} description={t("week.usual.text")}
      footer={(
        <div className="flex flex-wrap gap-3">
          {view.hasUsual && <Button size="tall" onClick={() => onSave([])}>{t("week.usual.remove")}</Button>}
          <Button look="primary" size="tall" className="grow" onClick={() => onSave(usual)}>{t("week.usual.save")}</Button>
        </div>
      )}>
      <div className="grid gap-4 md:grid-cols-2">
        {usual.map((occasion, i) => (
          <Field key={i} label={format.weekday(`2024-01-0${i + 1}`)}>
            <Select value={occasion} onChange={(e) => setUsual(usual.map((o, at) => (at === i ? (e.target.value as OccasionId) : o)))}>
              {OCCASION_IDS.map((id) => <option key={id} value={id}>{occasionLabel(t, id)}</option>)}
            </Select>
          </Field>
        ))}
      </div>
    </Sheet>
  );
}
