# Style profile

After the first sign-in, a short setup asks for the language, the design and your own AI provider (optional). Then OUTFITNOISE asks in ten steps about style, colours, fit and daily life. Each step says what it changes, and each question says if one or several answers count. The fit of the upper and of the lower body are separate questions. Everything is optional, **Later** remembers the position. The result is under **Settings → Style DNA**, and you can change each entry.

- **Without an AI provider**, or when its outfits are switched off, styles, colours, patterns, materials, garments, contrast, feeling for warmth and your way to work affect the suggestions.
- **The AI provider** gets the profile only for ratings, conversations and the outfits for today and tomorrow. Sizes, age, gender and everything about the body stay on the server until the person shares them. The name is never sent.
- **Noise AI Memory** keeps sentences, with an end date if you want, and shows what the app learned from feedback. You can switch off, delete and reset all of it. Feedback that you gave once counts half and fades with a half-life of half a year, until you confirm it.
- **Learn from pictures** (under Style DNA) reads up to six favourite outfits, inspiration pictures or mood boards. The browser puts them on one sheet, smaller and without metadata, and the sheet goes to your provider in one request. OUTFITNOISE does not store the pictures. It takes over only what you select.

The questions are in one place, `lib/domain/style-questions.ts`.

![Style DNA](../assets/screenshots/en/style-dna-desktop.webp)

What the provider gets from the profile, and what never leaves the server: [Data protection](../security/data-protection.md).
