"use client";
import { useState, useSyncExternalStore } from "react";
import { clearDayAction, setPurposeAction, swapDaysAction } from "@/app/actions/week";
import { askForLooks } from "@/components/ask-for-looks";
import { useT } from "@/i18n/client";
import type { WeekPart } from "@/lib/server/ai-week";
import type { WeekAnswer, WeekDay, WeekView } from "@/lib/server/week";

export type Plan = ReturnType<typeof usePlan>;

/** The days on the screen, of the week or of a journey, and everything that changes them. */
export function usePlan(initial: WeekView) {
  const t = useT();
  const trip = initial.trip?.id ?? null;
  const [view, setView] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  /** The days that still wait for the AI. */
  const [waiting, setWaiting] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [swapping, setSwapping] = useState<string | null>(null);
  const [asking, setAsking] = useState<WeekDay | null>(null);
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);

  /** One change at a time. The answer is always the plan as it is now, also when the change was refused. */
  async function change(what: string, work: () => Promise<WeekAnswer | null>): Promise<boolean> {
    if (busy) return false;
    setBusy(what);
    setSwapping(null);
    setAsking(null);
    setNotice(null);
    const answer = await work().catch(() => undefined);
    setBusy(null);
    if (!answer) {
      setNotice({ text: t(answer === null ? "week.error.gone" : "today.offline.unchanged"), error: true });
      return false;
    }
    setView(answer.view);
    setNotice(answer.text ? { text: answer.text, error: !answer.ok } : null);
    return answer.ok;
  }

  /** One question for all days the person has not decided. Each look appears as soon as it is written, the server has the last word. */
  async function compose() {
    if (busy) return;
    const before = view;
    setBusy("ai");
    setNotice(null);
    setWaiting(before.days.filter((d) => d.state === "open" || d.state === "planned").map((d) => d.day));
    const answer = await askForLooks<WeekPart, WeekAnswer>({ week: true, ...(trip && { trip }) }, ({ day, pieces, title }) => {
      setWaiting((list) => list.filter((d) => d !== day));
      setView((v) => ({ ...v, days: v.days.map((d) => (d.day === day ? { ...d, pieces, title, state: "planned", problem: null, repeats: null } : d)) }));
    });
    setBusy(null);
    setWaiting([]);
    setView(answer?.done?.view ?? before);
    setNotice(answer?.done ? { text: answer.done.text ?? "", error: !answer.done.ok } : { text: answer?.error ?? t("week.ai.lost"), error: true });
  }

  return {
    view, setView, busy, waiting, notice, setNotice, ready, swapping, asking, setSwapping, setAsking, change, compose,
    swap: (first: string, second: string) => void change(first, () => swapDaysAction(first, second, trip)),
    clear: (day: string) => void change(day, () => clearDayAction(day, trip)),
    decide: (day: string, purpose: Pick<WeekDay, "occasion" | "note">) => {
      // The choice stays visible while the server looks for a look.
      setView((v) => ({ ...v, days: v.days.map((d) => (d.day === day ? { ...d, ...purpose } : d)) }));
      void change(day, () => setPurposeAction(day, purpose, trip));
    },
  };
}
