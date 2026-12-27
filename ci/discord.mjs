// Posts the text of a published version to Discord, once, after its page exists on GitHub.
//   node ci/discord.mjs   publish.yml: VERSION, REFERENCE and the secret DISCORD_RELEASE_WEBHOOK
// Limits and fields: https://docs.discord.com/developers/resources/webhook#execute-webhook
import { appendFileSync } from "node:fs";
import { readText, splitText, VERSION } from "./release.mjs";
import { isMain } from "./util.mjs";

/** All embeds of a message may hold 6000 characters together. Two texts of this length leave room for the titles. */
const MAX_TEXT = 2_850;
const COLOUR = 0xff3b30;
const TRIES = 3;

/** Ends at a whole line and says where the rest is. */
export function shorten(text, rest) {
  if (text.length <= MAX_TEXT) return text;
  const room = text.slice(0, MAX_TEXT - rest.length - 2);
  return `${room.slice(0, Math.max(room.lastIndexOf("\n"), 0) || room.length).trimEnd()}\n\n${rest}`;
}

/** The values to copy, then the text in English and in German, as on the page of the release. */
export function discordMessage({ version, reference, page, text }) {
  const [english, german] = splitText(text);
  return {
    content: [
      `**OUTFITNOISE ${version}**\n<${page}>`,
      `Exactly this version (recommended) · Genau diese Version (empfohlen):\n\`\`\`env\nGARDEROBE_IMAGE=${reference}\n\`\`\``,
      `Always the newest stable version · Immer die neueste stabile Version:\n\`\`\`env\nGARDEROBE_IMAGE=${reference.replace(/@.*$/, ":latest")}\n\`\`\``,
    ].join("\n"),
    embeds: [
      // Discord shows only the first of several embeds with the same address, so the second one has none.
      { title: `What is new in ${version}`, url: page, color: COLOUR, description: shorten(english, `[Read everything on GitHub](${page})`) },
      { title: `Was ist neu in ${version}`, color: COLOUR, description: shorten(german, `[Alles auf GitHub lesen](${page})`) },
    ],
    // A text never calls anybody, whatever it contains.
    allowed_mentions: { parse: [] },
  };
}

/** The address is a secret: no message of an error may contain it. */
export function webhookAddress(value) {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (url?.protocol !== "https:" || !["discord.com", "discordapp.com"].includes(url.host) || !/^\/api\/(v\d+\/)?webhooks\/\d+\/[\w-]+$/.test(url.pathname)) {
    throw new Error("DISCORD_RELEASE_WEBHOOK is no webhook address of Discord. Copy it again from the settings of the channel.");
  }
  // Without this, Discord does not say that a message was not saved.
  url.searchParams.set("wait", "true");
  return url;
}

export async function post(url, message, { send = fetch, wait = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
  for (let attempt = 1; ; attempt++) {
    const response = await send(url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(20_000),
      headers: { "content-type": "application/json", "user-agent": "DiscordBot (https://github.com/OutfitNoise/OUTFITNOISE, 1)" }, body: JSON.stringify(message),
    }).catch(() => { throw new Error("Discord did not answer. Look into the channel before you run this job again, the message may have arrived."); });
    if (response.ok) return;
    const answer = await response.json().catch(() => ({}));
    if (response.status === 429 && attempt < TRIES) { await wait(Math.min(Number(answer.retry_after) || 1, 30) * 1_000); continue; }
    const reason = { 401: "the address is wrong", 404: "the webhook does not exist any more" }[response.status] ?? String(answer.message ?? "no reason given").slice(0, 200);
    throw new Error(`Discord refused the message (${response.status}): ${reason}.`);
  }
}

async function main() {
  const { VERSION: version = "", REFERENCE: reference = "", DISCORD_RELEASE_WEBHOOK: webhook, GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_STEP_SUMMARY } = process.env;
  // A fork, or an installation without Discord, publishes too.
  if (!webhook) return console.log("::notice::There is no secret DISCORD_RELEASE_WEBHOOK, so nothing was posted to Discord.");
  if (!VERSION.test(version) || !/@sha256:[0-9a-f]{64}$/.test(reference)) throw new Error("VERSION or REFERENCE is wrong.");
  const text = readText(version);
  if (!text) throw new Error(`The text .github/release-notes/${version}.md is missing.`);
  await post(webhookAddress(webhook.trim()), discordMessage({ version, reference, text, page: `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/releases/tag/v${version}` }));
  console.log(`Posted v${version} to Discord.`);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `Posted v${version} to Discord.\n`);
}

if (isMain(import.meta.url)) {
  try { await main(); } catch (error) { console.error(`✗ ${error.message}`); process.exitCode = 1; }
}
