# AI providers

AI is optional. Without a provider, the rules of the app choose the outfits, and everything around the closet works. With a provider, the app can also recognise clothes, rate outfits, put the daily looks together and talk with you.

OUTFITNOISE has no AI of its own and no account with a provider. You bring your own key, the provider sends the bill to you, and its rules for your data apply.

## Which providers work

Every service with an **OpenAI-compatible** interface (`/chat/completions`). The settings offer these addresses:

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
| Model for pictures | Understand pictures | Recognise a piece, read an outfit photo, rate an outfit, Wardrobe Check, learn from pictures, looks for today and tomorrow if the AI may see your pieces |
| Model for text | Answer in JSON by a schema, or at least follow the instruction to do so | Looks for today and tomorrow without pictures, Noise AI, online search (there it also needs tools) |
| Model for background removal | Edit pictures and return them with a transparent background | Remove a background that the server cannot remove itself |

One model that understands pictures can do the first two. The quality with real models was not tested systematically, see [Status](../development/status.md).

## Set it up

Each person does this for themselves: **Settings → AI provider**, or in the setup after the first sign-in.

1. Create an API key at your provider. If possible, limit it to this purpose and set a spending limit there.
2. Choose the provider or enter the address, and enter the key.
3. **Load models** and choose from the lists. If your provider has no list, type the name.
4. **Test connection**, then save.
5. Switch on the functions that you want, for example the looks of the AI.

The server stores the key encrypted. It belongs to you **and** to this address: with a new address, the app deletes it. The browser only ever sees the last four characters.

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

## Limits and cost

The app counts per person, so that a mistake does not become expensive:

| Action | Per hour | Per day |
| --- | --- | --- |
| Recognise a piece | 200 | 1,000 |
| Rate an outfit | 20 | 60 |
| Read an outfit photo | 20 | 60 |
| Compare unclear pieces | 20 | 60 |
| Looks for today and tomorrow | 60 | 300 |
| Message to Noise AI | 60 | 250 |
| Learn from pictures | 10 | 30 |
| Online search | 20 | 60 |
| Background removal with AI | 15 | 40 |

The limits are fixed in `lib/ai/limits.ts`. **Settings → AI provider** shows your use of the last 30 days in tokens, as the provider reported it. The bill of the provider counts, not this number. An online search has an additional price at the provider: [OpenAI](https://developers.openai.com/api/docs/pricing), [OpenRouter](https://openrouter.ai/docs/guides/features/server-tools/web-search).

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
| The limit is reached | Wait until the next full hour or the next day |
