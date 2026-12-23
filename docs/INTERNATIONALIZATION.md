# Internationalization

OUTFITNOISE speaks English and German. English is the default, the fallback and the canonical source. This page shows how it works and what you do when you write a new text or add a language.

## Architecture

The app uses [`use-intl`](https://next-intl.dev), the framework-independent core of `next-intl`, with [ICU messages](https://unicode-org.github.io/icu/userguide/format_parse/messages/). The full `next-intl` package was not chosen, because its build plugin brings two native compilers (`@swc/core`, `@parcel/watcher`) that this app does not need. Everything runs on your own server; no translation service is called.

| File | Task |
| --- | --- |
| `i18n/config.ts` | The list of languages, and how a language is chosen |
| `messages/en.json`, `messages/de.json` | All texts. **Exactly one file per language** |
| `i18n/types.ts` | The type of the translator. A wrong key is a TypeScript error |
| `i18n/server.ts` | `getT()`, `getFormat()`, `getLocale()` for Server Components, actions and routes |
| `i18n/client.tsx` | `useT()`, `useFormat()` for Client Components |
| `i18n/localized.tsx` | `<Localized>` hands texts to Client Components, `titled()` makes page titles |
| `i18n/translator.ts` | `translatorFor(locale)` without a request, for mails |
| `i18n/format.ts` | Dates, times, numbers, prices, measures, temperatures |
| `i18n/said.ts` | Messages that are kept as a key, so that they follow a language change |
| `lib/domain/words.ts`, `lib/domain/vocabulary.ts` | Stored ids to words, and words of any language to ids |

The addresses of the pages (`/schrank`, `/einstellungen`) are the same in every language. They are identifiers, saved links keep working, and no language is part of an address.

## Supported languages

| Language | Code | Status |
| --- | --- | --- |
| English | `en` | Default, fallback, source of all keys |
| German | `de` | Complete. Informal "du" |

The brand names OUTFITNOISE, Noise AI and Style DNA are not translated.

## File structure

One JSON file per language in `messages/`, named after its code. The first level is the area (`wardrobe`, `settings`, `errors` …), below it groups as needed:

```json
{
  "wardrobe": {
    "first": { "title": "Photograph a piece you like to wear" }
  }
}
```

Do not split a language into several files. The server reads the whole file, but a browser only receives the areas that a page names in `<Localized>`. The complete files never reach a browser: `i18n/messages.ts` is marked `server-only`.

## Key naming

- English, camelCase, and named after the meaning, not after the wording: `outfits.critique.send`, not `sendAndRate`.
- Always write the complete key: `t("today.wear")`. So a text search finds every use.
- Values that come from the database use their id as the last part: `vocabulary.colors.dark_green`.
- Whole sentences only. Never put a sentence together from fragments, because the order of words differs between languages.
- Placeholders and plurals are ICU: `"{count, plural, one {# piece} other {# pieces}}"`.

## Adding a translation

1. Add the key and the English text to `messages/en.json`.
2. Add the same key with the German text to `messages/de.json`, with the same placeholders.
3. Use it with `t("area.key")`.
4. Run `pnpm i18n:check`.

If a text is missing in a language, the app shows the English one. This is a safety net only: the check fails before it can happen.

## Adding a language

Example for French:

1. Add one line to `LOCALES` in `i18n/config.ts`:

   ```ts
   fr: { name: "French", nativeName: "Français", dir: "ltr", region: "FR" },
   ```

2. Copy `messages/en.json` to `messages/fr.json` and translate all values.
3. Add the file in `i18n/messages.ts`. TypeScript reports an error until you do:

   ```ts
   export const TRANSLATIONS: Record<Locale, Messages> = { en, de, fr };
   ```

4. Copy `public/offline.html` to `public/offline.fr.html` and translate it. This page works without a server, so it cannot read the message files.
5. Run `pnpm i18n:check`, and look at the app in the new language.

The language switcher, the detection, the AI answers and the invitations read `LOCALES` and need no change. The database accepts every valid language code. A language that is written from right to left also needs a visual check: `<html dir>` is set, but the layout was only checked from left to right.

Only add a language that is complete. A placeholder language is worse than none.

## Server Components

```tsx
import { titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";

export const generateMetadata = titled("forgotPassword"); // metadata.forgotPassword

export default async function ForgotPassword() {
  const t = await getT();
  return <h1>{t("auth.forgot.title")}</h1>;
}
```

## Client Components

The page names the areas that its Client Components use. Areas of the layouts above are already there.

```tsx
// page.tsx, on the server
<Localized use={["wardrobe", "products"]}>
  <WardrobeScreen items={items} />
</Localized>
```

```tsx
// in the component
"use client";
const t = useT();
return <Button aria-label={t("common.close")}>{t("common.done")}</Button>;
```

Text inside of a sentence that is a link or a button uses `t.rich`:

```tsx
t.rich("styleProfile.wizard.failed", {
  again: (text) => <button type="button" onClick={retry}>{text}</button>,
});
```

Keep a message in state as a key (`Said` in `i18n/said.ts`) when it can stay visible while the person changes the language. `say(t, said)` makes the text.

## Server Actions

```ts
export async function saveProfileAction(input: ProfileInput) {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, text: (await getT())("errors.profileInvalid") };
  // …
  return { ok: true, text: (await getT())("common.saved") };
}
```

## API errors

`problem()` in `lib/server/guard.ts` answers with a text for people and a stable code for programs:

```ts
return problem(413, "errors.photoTooLarge", { max: 8 });
// { "error": "<text in the language of the person>", "code": "photoTooLarge" }
```

The code never changes with the language. Errors of an AI provider use `aiProblem()` with a code from `lib/ai/errors.ts`. Logs and thrown errors are for developers and stay English.

## Validation messages

Schemas (zod) decide only if an input is valid. The text comes from the message files, with the limit as a parameter, so that it is never written twice:

```tsx
<Field label={t("auth.password")} hint={t("auth.passwordHint", { min: PASSWORD.min })}>
```

## Emails

`lib/auth/mail.ts` writes in the language that the **recipient** saved, not in that of the person or device that caused the mail. Somebody without a profile gets the language of the request.

The person who invites chooses the language of an invitation. The link carries it (`/einladung?lang=de#…`), and it applies until the invited person chooses another one.

## Localizing AI responses

Instructions for the model (`lib/ai/prompts.ts`) are English, in one version for all languages. The language of the answer is a parameter from `languageOf(userId)`:

```ts
{ language: "de", locale: "de-DE", responseLanguage: "German", measurementSystem: "metric", currency: "EUR" }
```

- Every prompt whose answer a person reads must receive it.
- Colours, patterns, materials and occasions come back as ids.
- Earlier conversations, ratings and memories keep their language. Nothing is translated afterwards, because that would cost money without a request.

## Locale detection

The first one that names a supported language decides:

1. The language that is saved in the account
2. The cookie `outfitnoise-locale` of the language switcher
3. `?lang=` of an invitation link
4. The languages of the browser (`Accept-Language`)
5. English

An explicit choice writes the cookie and, when signed in, the account. The server knows the language before it sends the page, so there is no flash of another language. The switch changes only the texts: the page, the session, inputs and drafts stay.

## Fallback behavior

| Case | Result |
| --- | --- |
| Unsupported language | The next source in the list, in the end English |
| `de-AT`, `en-US` | German, English |
| Missing or empty translation | The English text |
| Stored value without a translation, such as an own colour name | The value as the person wrote it |

## Regional formatting

Formats do not depend on the language. Somebody can read English and use Swiss dates. Each person can set region, time zone, date order, hours, measures and temperature in the settings; what is not set follows the region, and the region follows the language.

```ts
const f = await getFormat();   // in a component: useFormat()
f.day("2026-12-23");           // 23/12/2026 or 23.12.2026
f.price(4990);                 // €49.90 or 49,90 €
f.degrees(21);                 // 21 or 70
f.measure(180, "cm");          // { value: 180, unit: "cm" } or { value: 70.9, unit: "in" }
```

Stored values stay in centimetres, kilograms, Celsius and euro cents. Prices are always in euros: the app knows no exchange rate and converts nothing.

## Database values

A label is never an identifier. The database holds ids (`dark_green`, `cotton`), and `wordFor(t, "colors", id)` gives the word. `canonical("colors", "dunkelgrün")` finds the id for a word in any language.

Migration `0011_languages` turned the earlier German words into ids. Words that it did not know are the person's own and stayed as they were. The migration changes data: to go back to a version before it, restore the backup from before the update.

Never translated: names of pieces, notes, memories, conversations, brands, free text, and the type and details of a piece (`subcategory`).

## Testing translations

| What | Where |
| --- | --- |
| Detection, formats, prices, words | `tests/unit/i18n.test.ts` |
| The two checks themselves | `tests/ci/languages.test.ts` |
| Upgrade of German data | `tests/db/language-upgrade.test.ts` |
| Switching, kept inputs, no visible keys | `tests/e2e/language.spec.ts` |
| Critical paths, layout, accessibility, screenshots | Playwright projects that end in `-en`, the others are German |

Browser tests do not repeat texts. `t()` from `tests/e2e/support.ts` gives the text in the language of the project:

```ts
await page.getByRole("button", { name: t("wardrobe.add") }).click();
```

Plan 30 to 40 % more space for other languages and look at 320 px width.

## Running validation scripts

```sh
pnpm i18n:check   # message files and fixed texts in the code
pnpm docs:check   # links, language of the documents, both READMEs
```

Both are part of the job `quality` and block a merge. `i18n:check` fails for missing, empty, unknown and duplicate keys, for different placeholders, for invalid ICU, and for visible text in the code. It lists unused keys and texts that are the same in both languages as a note.

A fixed text that is correct goes into `ci/i18n-exceptions.json` with file, text and reason. An entry that matches nothing any more fails too.

## Maintaining both READMEs

`README.md` is English and canonical. `README.de.md` is its complete German equivalent. Change both in the same commit: the same sections in the same order, the same commands and the same links. The first line below the title is the language switcher in both files. `pnpm docs:check` compares them, but it cannot judge a translation, so read both.

All other documents are English only.
