# AI providers

AI is optional. Without a provider, the rules of the app choose the outfits, and everything around the closet works. With a provider, the app can also recognise clothes, rate outfits, put the daily looks together and talk with you.

OUTFITNOISE has no AI of its own and no account with a provider. There are two ways to connect one, and its rules for your data apply in both:

- **API key:** you bring the key of a provider, and the provider sends the bill to you. At OpenRouter you can [sign in](#sign-in-with-openrouter) instead of copying a key.
- **ChatGPT plan:** you use the limit of your own ChatGPT Plus or Pro, see [below](#use-your-chatgpt-plan).

## Which providers work

With an API key, every service with an **OpenAI-compatible** interface (`/chat/completions`). The settings offer these addresses:

| Provider | Address | Online product search, AI background removal |
| --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | yes |
| OpenRouter | `https://openrouter.ai/api/v1` | yes |
| Groq | `https://api.groq.com/openai/v1` | no |
| Mistral | `https://api.mistral.ai/v1` | no |
| Ollama (own server) | `http://ollama:11434/v1` | no |
| LM Studio (own server) | `http://lmstudio:1234/v1` | no |

For another provider, enter its address yourself. It ends before `/chat/completions`.

Providers change their models and prices often. So this page names no model. Look at the list of your provider and choose by the ability that a function needs.

## Which model for what

| Field in the settings | The model must | Used for |
| --- | --- | --- |
| Model for pictures | Understand pictures | Recognise a piece, read an outfit photo, rate an outfit, recreate a look, Wardrobe Check, learn from pictures, looks for today, tomorrow, the week, a trip and an event if the AI may see your pieces |
| Model for text | Answer in JSON by a schema, or at least follow the instruction to do so | Looks for today, tomorrow, the week, a trip and an event without pictures, Noise AI, online search (there it also needs tools) |
| Model for background removal | Edit pictures and return them with a transparent background | Remove a background that the server cannot remove itself |

One model that understands pictures can do the first two. The quality with real models was not tested systematically, see [Status](../development/status.md).

## Set it up with an API key

Each person does this for themselves: **Settings → AI provider → API key**, or in the setup after the first sign-in.

1. Create an API key at your provider. If possible, limit it to this purpose and set a spending limit there.
2. Choose the provider or enter the address, and enter the key.
3. **Load models** and choose from the lists. If your provider has no list, type the name.
4. **Test connection**, then save.
5. Switch on the functions that you want, for example the looks of the AI.

The server stores the key encrypted. It belongs to you **and** to this address: with a new address, the app deletes it. The browser only ever sees the last four characters.

### Sign in with OpenRouter

OpenRouter can create the key for you. You do not see it, and you do not have to copy it.

1. Choose **OpenRouter** as the provider, then **Sign in with OpenRouter**.
2. Sign in at OpenRouter and allow the access. There you can also set a spending limit for this key.
3. OpenRouter leads you back to OUTFITNOISE. If it shows a code instead, copy the code, go back and paste it under **Code from OpenRouter**. You have ten minutes for this.
4. **Load models**, choose one for pictures and one for text, then save.

The result is an ordinary key, paid with your credit at OpenRouter. It replaces a key that was stored before. **Remove** in the settings of OUTFITNOISE deletes only the copy on your server. To end the access completely, also delete the key at OpenRouter under **Keys**.

OpenRouter leads back only to an address with `https` and without a port, with port 3000, or to `localhost` ([source](https://openrouter.ai/docs/guides/overview/auth/oauth)). For every other address it shows the code. OUTFITNOISE knows this and shows the field for it.

## Use your ChatGPT plan

With ChatGPT Plus or Pro, OUTFITNOISE can use the limit of your plan. You need no API key and no API credit. OpenAI calls this [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source). You do not sign in to OUTFITNOISE with it, only the AI uses it.

1. Open **Settings → AI provider → ChatGPT plan**. This is easiest on a computer. One sign-in is enough for all your devices.
2. Choose **Continue with ChatGPT**. A new tab opens. Sign in at OpenAI and allow the access.
3. The browser then shows an **error page**. That is expected. Copy the whole address from the address bar, see [Copy the address](#copy-the-address). It begins with `http://127.0.0.1:14551/auth/callback`.
4. Go back to OUTFITNOISE, paste the address and choose **Connect**. You have ten minutes for this.
5. Choose **Test connection**. OUTFITNOISE takes the first model in the list of OpenAI. **Load models** shows the others.

Why the error page: for apps that people host themselves, OpenAI sends the browser only to an address on the device of the person. Nothing answers there, but the address contains what OUTFITNOISE needs. It works once and only in the browser that began the sign-in. Still, send it to nobody.

### Copy the address

| Device | Copy on the error page | Paste in OUTFITNOISE |
| --- | --- | --- |
| Computer | Click into the address bar, which selects the whole address. Then `Ctrl` + `C`, on a Mac `⌘` + `C` | Go back to the tab, click into the field, then `Ctrl` + `V` or `⌘` + `V` |
| Android | Touch and hold the address bar, then **Copy link**. If your browser does not have that, tap the address bar and then the copy icon | Go back to the tab, touch and hold the field, then **Paste** |
| iPhone, iPad | In Safari, touch and hold the address bar, then **Copy Link**, in older versions **Copy** | Go back to the tab, touch and hold the field, then **Paste** |

- **Do not type the address.** It is long, and the end that you do not see is the important part.
- **Installed app:** for the sign-in, open OUTFITNOISE in the browser. In the installed app it can be hard to get at the address of the error page. The sign-in then counts in the app too.
- **Phone too fiddly?** Do it once on a computer. The sign-in belongs to your account in OUTFITNOISE, not to the device.
- **The tab was reloaded:** OUTFITNOISE shows the field again for ten minutes. You do not have to begin again.

| | ChatGPT plan | API key |
| --- | --- | --- |
| Cost | Counts towards the limit of your plan | The provider charges you per request |
| Who | Each person connects their own plan. A plan for everybody on the server is not possible | Your own key, or the offer of the operator |
| Recognise, scan, rate, looks, Noise AI | yes | yes |
| Online product search | yes, OpenAI decides how often it searches | OpenAI, OpenRouter, at most three searches per click |
| Background removal with AI | no | OpenAI, OpenRouter |
| Shop links, background removal without AI | yes | yes |

- **Both can be stored, one is in use.** You change it under **Settings → AI provider**. OUTFITNOISE never changes from your plan to the API key by itself, because the key costs money. When the limit of your plan is reached, you see a message.
- **The limit** is the one of your plan. Other apps that use the plan count too. [ChatGPT shows how much is left](https://chatgpt.com/settings/usage). The [limits of OUTFITNOISE](#limits-and-cost) also apply.
- **The sign-in** renews itself. After 30 days without use you sign in again, and usually also after the restore of a backup.
- **Disconnect** ends the access at OpenAI and deletes it on your server. If OpenAI does not confirm it, OUTFITNOISE says so. Then remove OUTFITNOISE in the settings of ChatGPT.
- **Your data at OpenAI:** with Plus and Pro, "Improve the model for everyone" is on by default. OpenAI does not say clearly if this also counts for requests from other apps. You can switch it off under [Data controls](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt).
- **Not everywhere:** OpenAI decides which accounts and countries can use it, see [Using your ChatGPT plan in other apps](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites).

This way is meant for people who host OUTFITNOISE themselves. Whoever offers it as a hosted or paid service needs the approval of OpenAI first.

## AI in your own network

By default, the server calls only public HTTPS addresses. This protects your network from requests that somebody could trigger through the app. The operator allows single servers:

```text
AI_ALLOWED_PRIVATE_HOSTS=ollama:11434,192.168.1.30:1234
```

- Allowed forms: `host`, `host:port` or `[ipv6]:port`, separated by commas. Give the port.
- Allowed servers may use HTTP. Everybody with an account can use them.
- `localhost`, link-local and metadata addresses stay forbidden. Inside the container, `localhost` is the container itself, not your server. Use the name of the container in the same Docker network or the address of the server.

**Example with Ollama** in the same Compose project, in your own `compose.override.yaml`:

```yaml
services:
  ollama:
    image: ollama/ollama
    restart: unless-stopped
    volumes: [ollama:/root/.ollama]
volumes:
  ollama:
```

Add `AI_ALLOWED_PRIVATE_HOSTS=ollama:11434` to `.env` and start again. Load a model that understands pictures, and one for text if you want another one: `docker compose exec ollama ollama pull <model>`. Then enter `http://ollama:11434/v1` in the app, with any text as the key if the field asks for one. A server without a graphics card can be too slow: the app gives up after a time limit.

## One provider for everybody

The operator can offer a provider, for example for a family:

```text
DEFAULT_AI_ENABLED=true
DEFAULT_AI_BASE_URL=https://api.openai.com/v1
DEFAULT_AI_API_KEY=<key>
DEFAULT_AI_VISION_MODEL=<model that understands pictures>
DEFAULT_AI_TEXT_MODEL=<model for text>
```

- It is an offer. Each person chooses it in their settings and sees where their data goes. Nobody is switched on silently.
- People can choose other models at the same address without a key of their own.
- With another address, the key of the operator does not count. Then the person needs their own.
- **You pay for all of it.** The limits below apply per person.
- A ChatGPT plan cannot be offered to everybody. Each person connects their own.

## Limits and cost

The app counts per person, so that a mistake does not become expensive:

| Action | Per hour | Per day |
| --- | --- | --- |
| Recognise a piece | 200 | 1,000 |
| Rate an outfit | 20 | 60 |
| Read an outfit photo | 20 | 60 |
| Compare unclear pieces | 20 | 60 |
| Looks for today, tomorrow and an event, a look recreated from a picture, a planned week or trip (counts once each) | 60 | 300 |
| Message to Noise AI | 60 | 250 |
| Learn from pictures | 10 | 30 |
| Online search | 20 | 60 |
| Background removal with AI | 15 | 40 |

The limits are fixed in `lib/ai/limits.ts`. **Settings → AI provider** shows your use of the last 30 days in tokens, as the provider reported it, for the API key and the ChatGPT plan together. The bill of the provider counts, not this number. With an API key, an online search has an additional price at the provider: [OpenAI](https://developers.openai.com/api/docs/pricing), [OpenRouter](https://openrouter.ai/docs/guides/features/server-tools/web-search).

## How long it takes

New looks are the slowest question, because the model plans, judges and explains up to six outfits. Most of this time passes at the provider. What helps:

- Choose a faster model. Models that think for a long time before they write are slow here. If the AI may see your pieces, the vision model counts, otherwise the text model.
- Switch **Let the AI see your pieces** off. Then no contact sheets go along, but the looks may get worse.

The log of the app measures it. Open it as described under [Problems](../troubleshooting.md):

| Line | Value | Meaning |
| --- | --- | --- |
| `ai answer` | `model`, `ms` | One answer of the provider, in thousandths of a second. This line appears for every question to a vision or text model |
| | `firstTextMs` | Until the provider wrote the first character. If this is most of `ms`, the model thinks for a long time. Missing if the provider answered in one piece |
| | `inputTokens`, `outputTokens` | Size of question and answer |
| | `failed` | The reason, if there was no answer |
| `looks ready` | `ms`, `firstLookMs` | Until all looks were ready, and until the first one was ready to be shown |
| | `preparedMs`, `picturesMs` | Time of the app itself, before it asked the provider |
| | `sheets`, `pieces`, `looks` | Contact sheets and pieces that went along, and looks that came back |

Two lines `ai answer` before one line `looks ready` mean that the app had to ask twice. The lines contain no names, pictures, questions or answers.

## What the provider gets

See [Data protection](../security/data-protection.md). In short: photos and words that belong to the action, never your name, email address or place.

## Problems

| Message or sign | Cause and solution |
| --- | --- |
| The key is refused | The key is wrong, has expired or has no credit |
| The model is not known | Load the list again. Some providers write the name with a prefix |
| The picture test fails | The model does not understand pictures. Choose another one |
| The address is refused | It is private. The operator has to allow it, see above |
| All looks appear at the same time | The provider or a proxy hands over the answer in one piece. Nothing is wrong, it only takes longer until the first look, see [Reverse proxy](../deployment/reverse-proxy.md) |
| A search or a picture stops after some time | The proxy waits too short, see [Reverse proxy](../deployment/reverse-proxy.md) |
| The provider ended the request with an error | Try again after some minutes. If it stays, the server log names the status: look for `ai provider did not answer`, or for `chatgpt plan did not answer` with a ChatGPT plan |
| The limit is reached | Wait until the next full hour or the next day |
| ChatGPT plan: "This is not the right address" | Copy the whole address of the error page, from `http://` to the end, see [Copy the address](#copy-the-address) |
| ChatGPT plan: the sign-in is too old or belongs to another try | More than ten minutes have passed, or the sign-in began in another browser. Start again with step 1 |
| ChatGPT plan: another account than before | Choose **Sign in with another ChatGPT account** |
| ChatGPT plan: the limit is reached | [ChatGPT shows](https://chatgpt.com/settings/usage) when it goes on. Until then you can use an API key |
| ChatGPT plan: OpenAI does not allow the request | The account has no Plus or Pro, or OpenAI does not offer this in your country |
| ChatGPT plan: the sign-in is no longer valid | It ended after 30 days without use, after a restore, or you removed it in ChatGPT. Sign in again |
| OpenRouter: the sign-in is too old or belongs to another try | More than ten minutes have passed, or the sign-in began in another browser. Start again |
| OpenRouter does not accept the code | A code works once. Choose **Sign in with OpenRouter** again and take the new one |
