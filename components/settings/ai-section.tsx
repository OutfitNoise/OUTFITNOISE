"use client";
import { ArrowUpRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { chooseAiAccessAction } from "@/app/actions/settings";
import { ChatGptForm } from "@/components/settings/chatgpt-form";
import { ProviderForm } from "@/components/settings/provider-form";
import { Button, Choice, Message } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import type { AiAccess } from "@/lib/ai/credentials";
import { docsUrl } from "@/lib/docs";
import type { AiSectionData } from "@/lib/server/ai-section";

/** Two ways to an AI: a provider with a key, or the person's own ChatGPT plan. Both may be stored, one is in use. */
export function AiSection({ setup, way: firstWay, offer, openRouter, tokens, start = false }: AiSectionData & { /** Shown while the person sets up OUTFITNOISE. */ start?: boolean }) {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const { access, provider, chatgpt } = setup;
  const [way, setWay] = useState<AiAccess>(firstWay);
  const [error, setError] = useState("");
  const [switching, startSwitch] = useTransition();
  const ready = { key: !!provider, chatgpt: chatgpt?.state === "connected" };
  const inUse = ready[access] ? access : null;
  const use = () => startSwitch(async () => {
    const result = await chooseAiAccessAction(way).catch(() => ({ ok: false as const, text: t("common.offline.server") }));
    setError(result.ok ? "" : result.text);
    router.refresh();
  });
  return (
    <section id="ki" aria-labelledby="ki-titel" className="space-y-5">
      <div>
        <h2 id="ki-titel">{t("settings.ai.title")}</h2>
        <p className="mt-1 text-small text-muted">{t("settings.ai.intro")}</p>
        <a href={docsUrl(t.locale, "ai")} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-small link">{t("settings.ai.guide")}<ArrowUpRight aria-hidden className="size-4 shrink-0" /></a>
      </div>
      <Choice legend={t("settings.ai.access.title")} value={way} onChange={setWay} options={[{ value: "key", label: t("settings.ai.access.key") }, { value: "chatgpt", label: t("settings.ai.access.chatgpt") }]} />
      {way !== access && (ready[way] || inUse) && (
        <div className="space-y-3">
          <Message>{t(inUse === "key" ? "settings.ai.access.usesKey" : inUse === "chatgpt" ? "settings.ai.access.usesChatgpt" : "settings.ai.access.usesNone")}</Message>
          {ready[way] && <Button disabled={switching} busy={switching} onClick={use}>{t(way === "key" ? "settings.ai.access.useKey" : "settings.ai.access.useChatgpt")}</Button>}
          {ready[way] && way === "key" && <p className="text-small text-muted">{t("settings.ai.access.useKeyHint")}</p>}
        </div>
      )}
      {error && <Message tone="error">{error}</Message>}
      {way === "key" ? <ProviderForm settings={provider} offer={offer} openRouter={openRouter} start={start} /> : <ChatGptForm setup={setup} />}
      {tokens.input + tokens.output > 0 && <p className="text-small text-muted">{t(tokens.searches > 0 ? "settings.ai.usageSearches" : "settings.ai.usage", { input: format.number(tokens.input), output: format.number(tokens.output), searches: format.number(tokens.searches) })}</p>}
    </section>
  );
}
