"use client";
import { ArrowUpRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { connectChatGptAction, disconnectChatGptAction, saveChatGptAction } from "@/app/actions/settings";
import { useDevice, useInstallState } from "@/components/install-prompt";
import { AllowedToAi, ModelPicker, OnlineSearch, searchOf, useAiChecks, type Note } from "@/components/settings/ai-parts";
import { Button, buttonStyle, Field, Input, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { CHATGPT_CALLBACK, CHATGPT_USAGE_URL } from "@/lib/ai/chatgpt-errors";
import type { AiSetup, ChatGptAccount } from "@/lib/ai/credentials";

/** The person's own ChatGPT plan: first the sign-in, then models and permissions. */
export function ChatGptForm({ setup }: { setup: AiSetup }) {
  const { chatgpt } = setup;
  const [ended, setEnded] = useState<{ confirmed: boolean } | null>(null);
  if (chatgpt?.state === "connected") return <Connected account={chatgpt} setup={setup} onEnd={setEnded} />;
  return <SignIn known={!!chatgpt} expired={chatgpt?.state === "expired"} ended={ended} />;
}

function SignIn({ known, expired, ended }: { /** An account was connected before. */ known: boolean; expired: boolean; ended: { confirmed: boolean } | null }) {
  const t = useT();
  const router = useRouter();
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const connect = async () => {
    setBusy(true);
    setError("");
    const result = await connectChatGptAction(address).catch(() => ({ ok: false as const, text: t("common.offline.server") }));
    setBusy(false);
    if (!result.ok) return setError(result.text);
    setAddress("");
    router.refresh();
  };
  return (
    <>
      {expired && <Message tone="warn">{t("settings.ai.chatgpt.ended")}</Message>}
      {ended && <Message tone={ended.confirmed ? "ok" : "warn"}>{t(ended.confirmed ? "settings.ai.chatgpt.disconnected" : "settings.ai.chatgpt.unconfirmed")}</Message>}
      <p>{t("settings.ai.chatgpt.intro")}</p>
      <p className="text-small text-muted">{t("settings.ai.chatgpt.privacy")}</p>
      <p className="text-small text-muted">{t("settings.ai.chatgpt.looks")} {t("settings.ai.chatgpt.without")}</p>
      <div className="space-y-3 border-t border-line pt-5">
        <h3>{t("settings.ai.chatgpt.step1")}</h3>
        <p className="text-small text-muted">{t("settings.ai.chatgpt.step1Text")} {t("settings.ai.chatgpt.devices")}</p>
        <a href="/api/chatgpt/start" target="_blank" rel="noopener" className={buttonStyle({ look: "primary" })}>{t("settings.ai.chatgpt.continue")}<ArrowUpRight aria-hidden className="size-4 shrink-0" /></a>
        {known && <p><a href="/api/chatgpt/start?other" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-1.5 text-small link">{t("settings.ai.chatgpt.other")}<ArrowUpRight aria-hidden className="size-4 shrink-0" /></a></p>}
      </div>
      <div className="space-y-3 border-t border-line pt-5">
        <h3>{t("settings.ai.chatgpt.step2")}</h3>
        <p className="break-words text-small text-muted">{t("settings.ai.chatgpt.step2Text", { address: CHATGPT_CALLBACK })}</p>
        <CopyHelp />
      </div>
      <form className="space-y-3 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
        <h3>{t("settings.ai.chatgpt.step3")}</h3>
        <Field label={t("settings.ai.chatgpt.address")} hint={t("settings.ai.chatgpt.step3Text")}>
          <Input inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={8000} value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <Button type="submit" look="primary" disabled={!address.trim() || busy} busy={busy}>{t("settings.ai.chatgpt.connect")}</Button>
        <div aria-live="polite">{error && <Message tone="error">{error}</Message>}</div>
      </form>
    </>
  );
}

/** How to copy the address on each device. The one in use is open. */
function CopyHelp() {
  const t = useT();
  const device = useDevice();
  const installed = useInstallState() === "installed";
  return (
    <>
      {installed && <Message>{t("settings.ai.chatgpt.copy.installed")}</Message>}
      <div className="border-t border-line text-small">
        {(["computer", "android", "apple"] as const).map((name) => (
          <details key={name} open={name === device} className="border-b border-line last:border-b-0">
            <summary className="min-h-11 py-2.5">{t(`settings.ai.chatgpt.copy.${name}`)}</summary>
            <p className="pb-4 text-muted">{t(`settings.ai.chatgpt.copy.${name}Text`)}</p>
          </details>
        ))}
      </div>
    </>
  );
}

function Connected({ account, setup, onEnd }: { account: ChatGptAccount; setup: AiSetup; onEnd: (result: { confirmed: boolean }) => void }) {
  const t = useT();
  const router = useRouter();
  const [draft, setDraft] = useState({ visionModel: account.visionModel, textModel: account.textModel, rerankEnabled: setup.allowed.rerankEnabled, looksPhotos: setup.allowed.looksPhotos, ...searchOf(setup.allowed) });
  const { OFFLINE, models, busy, notes, setNotes, run, loadModels, test } = useAiChecks("chatgpt", save);
  async function save(): Promise<boolean> {
    const result = await saveChatGptAction(draft).catch(() => OFFLINE);
    if (!result.ok) { setNotes([{ tone: "error", text: result.text }]); return false; }
    router.refresh();
    return true;
  }
  // OpenAI can end a sign-in at any time. When a check finds that out, the page shows the way back in.
  const check = (work: () => Promise<Note[]>) => async () => {
    const found = await work();
    router.refresh();
    return found;
  };
  const disconnect = async () => {
    const result = await disconnectChatGptAction().catch(() => null);
    if (!result) return [{ tone: "error" as const, text: t("common.offline.server") }];
    onEnd(result);
    router.refresh();
    return [];
  };
  return (
    <>
      <div>
        <Message tone="ok">{t(setup.access === "chatgpt" ? "settings.ai.chatgpt.connected" : "settings.ai.chatgpt.ready")}</Message>
        <p className="text-small text-muted">{t("settings.ai.chatgpt.usageText")}</p>
        <a href={CHATGPT_USAGE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-small link">{t("settings.ai.chatgpt.usage")}<ArrowUpRight aria-hidden className="size-4 shrink-0" /></a>
      </div>
      <div className="space-y-3 border-t border-line pt-5">
        <h3>{t("settings.ai.modelsTitle")}</h3>
        <p className="text-small text-muted">{t(models.length ? "settings.ai.modelsPick" : "settings.ai.modelsText")}</p>
        <Button disabled={busy !== null} busy={busy === "models"} onClick={() => run("models", check(loadModels))}>{t(models.length ? "settings.ai.modelsAgain" : "settings.ai.models")}</Button>
      </div>
      <ModelPicker label={t("settings.ai.visionModel")} hint={t("settings.ai.visionModelHint")} models={models} value={draft.visionModel} onChange={(visionModel) => setDraft({ ...draft, visionModel })} />
      <ModelPicker label={t("settings.ai.textModel")} hint={t("settings.ai.textModelHint")} models={models} value={draft.textModel} onChange={(textModel) => setDraft({ ...draft, textModel })} />
      <AllowedToAi value={draft} onChange={(allowed) => setDraft({ ...draft, ...allowed })} />
      <OnlineSearch value={draft} cost={t("settings.ai.chatgpt.searchCost")} onChange={(search) => setDraft({ ...draft, ...search })} />
      <p className="text-small text-muted">{t("settings.ai.chatgpt.without")}</p>
      <div className="flex flex-wrap gap-3">
        <Button look="primary" disabled={busy !== null} busy={busy === "save"} onClick={() => run("save", async () => [{ tone: "ok", text: t("common.saved") }])}>{t("common.save")}</Button>
        <Button disabled={busy !== null} busy={busy === "test"} onClick={() => run("test", check(test))}>{t("settings.ai.test")}</Button>
        <Button look="plain" disabled={busy !== null} busy={busy === "end"} onClick={() => run("end", disconnect, async () => true)}>{t("settings.ai.chatgpt.disconnect")}</Button>
      </div>
      {notes}
    </>
  );
}
