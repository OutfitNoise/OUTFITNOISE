"use client";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { closeOnboardingAction, saveAnswersAction } from "@/app/actions/style";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { QuestionInput } from "@/components/style-profile/question";
import { Button, cn } from "@/components/ui";
import { setAddress, useQuery } from "@/components/use-query";
import { useT } from "@/i18n/client";
import { isEmpty, stepText, type Answer, type Answers, type AnswersPatch } from "@/lib/domain/style-profile";
import { STEPS, type Question } from "@/lib/domain/style-questions";

const SAVE_AFTER_MS = 500;

/** The questions full screen. Every change saves itself; `only` edits one step from the Style DNA page. */
export function Questions({ initial, startAt, only }: { initial: Answers; startAt: number; only: boolean }) {
  const t = useT();
  const router = useRouter();
  const wanted = useQuery().get("schritt");
  const index = wanted === null ? startAt : Math.max(0, STEPS.findIndex((s) => s.id === wanted));
  const step = STEPS[index];
  const [answers, setAnswers] = useState(initial);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [leaving, setLeaving] = useState(false);
  const unsaved = useRef<AnswersPatch>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(index);

  useEffect(() => {
    if (shown.current === index) return;
    shown.current = index;
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, [index]);

  /** One save after the other, so that an older answer never lands last. What failed waits for the next attempt. */
  function save(nextStep?: number): Promise<boolean> {
    clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      const patch = unsaved.current;
      unsaved.current = {};
      if (nextStep === undefined && !Object.keys(patch).length) return true;
      setState("saving");
      const ok = await saveAnswersAction(patch, nextStep).then((r) => r.ok, () => false);
      if (!ok) unsaved.current = { ...patch, ...unsaved.current };
      setState(ok ? "saved" : "failed");
      return ok;
    });
    return queue.current;
  }
  function change(key: string, answer: Answer | null) {
    setAnswers((before) => {
      const next = { ...before };
      if (answer === null) delete next[key];
      else next[key] = answer;
      return next;
    });
    unsaved.current[key] = isEmpty(answer) ? null : answer;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), SAVE_AFTER_MS);
  }
  async function go(to: number) {
    if (await save(to)) setAddress("push", `?schritt=${STEPS[to].id}`);
  }
  async function leave(how: "later" | "done" | "edited") {
    setLeaving(true);
    const ok = (await save()) && (how === "edited" || (await closeOnboardingAction(how).then(() => true, () => false)));
    if (ok) return router.push(how === "later" ? "/" : "/stil");
    setState("failed");
    setLeaving(false);
  }

  const more = step.questions.filter((q) => q.more);
  const given = more.filter((q) => !isEmpty(answers[q.key])).length;
  const nothing = step.questions.every((q) => isEmpty(answers[q.key]));
  const last = index === STEPS.length - 1;
  const list = (questions: Question[]) => <div className="space-y-8">{questions.map((q) => <QuestionInput key={q.key} q={q} value={answers[q.key] ?? null} onChange={(a) => change(q.key, a)} />)}</div>;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-background pt-safe">
        <div className="mx-auto flex min-h-14 max-w-2xl flex-wrap items-center justify-between gap-x-2 px-4">
          {only ? <p className="type-navigation text-action">{t("metadata.style")}</p> : <><BrandLogo decorative variant="mark" /><p className="meta text-muted">{t("styleProfile.wizard.step", { step: index + 1, steps: STEPS.length })}</p></>}
          <div className="-mr-3 flex flex-wrap items-center">
            {!only && <LanguageSwitcher />}
            <Button look="plain" size="small" disabled={leaving} onClick={() => void leave(only ? "edited" : "later")}>{only ? t("common.close") : t("styleProfile.wizard.later")}</Button>
          </div>
        </div>
        {!only && (
          <div role="progressbar" aria-label={t("styleProfile.wizard.progress")} aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={index + 1} className="flex gap-1">
            {STEPS.map((s, i) => <span key={s.id} className={cn("h-1 flex-1 rounded-badge", i <= index ? "bg-primary" : "bg-line")} />)}
          </div>
        )}
      </header>
      <main id="inhalt" className="mx-auto w-full max-w-2xl flex-1 px-4 pb-10 pt-8">
        <h1 ref={title} tabIndex={-1} className="outline-none">{stepText(t, step.id, "title")}</h1>
        <p className="mt-3 max-w-prose text-secondary">{stepText(t, step.id, "intro")}</p>
        <p className="mb-8 mt-4 max-w-prose border-l-2 border-line-strong pl-3 text-small text-secondary"><strong className="font-medium text-ink">{t("styleProfile.wizard.effect")}</strong> {stepText(t, step.id, "effect")}</p>
        <div key={step.id}>
          {list(step.questions.filter((q) => !q.more))}
          {more.length > 0 && (
            <details className="mt-8 border-y border-line">
              <summary className="min-h-12 cursor-pointer py-3 type-label text-action">{t("styleProfile.wizard.more")}<span className="ml-2 font-body text-small font-normal text-muted">{given ? t("styleProfile.wizard.answered", { given, all: more.length }) : t("styleProfile.wizard.moreQuestions", { count: more.length })}</span></summary>
              <div className="pb-8 pt-4">{list(more)}</div>
            </details>
          )}
        </div>
      </main>
      <footer className="sticky bottom-0 z-30 border-t border-line bg-background pb-safe">
        <div className="mx-auto max-w-2xl px-4 py-3">
          <p aria-live="polite" className={cn("mb-2 min-h-5 text-small", state === "failed" ? "text-error" : "text-muted")}>
            {state === "failed"
              ? t.rich("styleProfile.wizard.failed", { again: (text) => <button type="button" className="link min-h-6" onClick={() => void save()}>{text}</button> })
              : t(`styleProfile.wizard.${state}`)}
          </p>
          <div className="flex flex-wrap gap-3">
            {!only && index > 0 && <Button size="tall" aria-label={t("common.back")} onClick={() => void go(index - 1)}><ArrowLeft aria-hidden className="size-5" /></Button>}
            {only || last
              ? <Button look="primary" size="tall" className="flex-1" busy={leaving} disabled={leaving} onClick={() => void leave(only ? "edited" : "done")}>{t("common.done")}</Button>
              : <Button look={nothing ? "quiet" : "primary"} size="tall" className="flex-1" onClick={() => void go(index + 1)}>{nothing ? t("styleProfile.wizard.skip") : t("common.next")}</Button>}
          </div>
        </div>
      </footer>
    </div>
  );
}
