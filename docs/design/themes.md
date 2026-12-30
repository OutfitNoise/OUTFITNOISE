# OUTFITNOISE themes

Six looks for one application. A theme changes colours, type, corners, lines, shadows, decoration and motion. It never changes what the app does, what it recommends or what it stores about clothes.

| Id | Name | Made for | Character |
| --- | --- | --- | --- |
| `noise` | NOISE, The Original | dark | Black, signal red, loud condensed type, no corners. The default |
| `blush` | BLUSH, Soft & Playful | light | Rosé, round shapes, romantic serif, small bow |
| `vogue` | VOGUE, Quiet Luxury | light | Paper, ink, fine lines, gold, fine serif |
| `pure` | PURE, Clean & Simple | the device | Neutral, clear, no decoration |
| `earth` | EARTH, Naturally You | light | Linen, moss, clay, soft corners, small leaf |
| `chrome` | CHROME, Digital Identity | dark | Violet night, cyan edges, fine grid |

Every theme works in light and dark, and every person can also follow the device. Names stay the same in all languages. Descriptions are translated.

## Architecture

| File | Task |
| --- | --- |
| `themes/registry.ts` | The list of themes. Only its ids are accepted, in the cookie, in the database and in Server Actions |
| `themes/tokens.ts` | The token contract, and which colours must be readable on which |
| `themes/base.css` | Neutral defaults and derived tokens. No colour values |
| `themes/<id>/theme.css` | The tokens of one theme, nothing else |
| `themes/<id>/config.ts` | Id, name, default mode, preview colours, font families |
| `themes/fonts.css`, `themes/fonts.ts` | Local fonts, their fallbacks and the preload list |
| `themes/server.ts` | The look of the first byte |
| `themes/theme-provider.tsx` | Preview, cancel and save in the browser |
| `app/globals.css` | Turns tokens into class names |
| `components/themes/` | Picker, cards, preview, comparison, hint |

Two attributes switch a theme on: `data-theme` and `data-mode` (`light`, `dark` or `system`), both on the same element. On `<html>` they dress the page. On any other element they dress only that part, which the cards and the comparison use.

```html
<html data-theme="blush" data-mode="system">
```

Components know no theme names. `ci/check-code.mjs` refuses a theme name, a `dark:` class, a free colour, and corners, shadows, fonts or capitals of Tailwind in `app/` and `components/`.

## Tokens

Write a colour once for both modes. The browser picks by `color-scheme`, so the system mode follows the device without a script.

```css
--primary: light-dark(#ba376b, #ff99bf);
```

Use the class names from `app/globals.css`:

| Need | Classes |
| --- | --- |
| Ground and text | `bg-background`, `bg-surface`, `bg-raised`, `text-ink`, `text-secondary`, `text-muted` |
| Main action | `bg-primary text-on-primary`, or `Button look="primary"` |
| The chosen one of several | `bg-selected text-on-selected` |
| Lines | `border-line`, `border-line-strong`, edge of a control `ring-control` |
| Corners | `rounded-card`, `rounded-button`, `rounded-input`, `rounded-image`, `rounded-dialog`, `rounded-sheet`, `rounded-badge` |
| Shadows | `shadow-card`, `shadow-button`, `shadow-dialog`, `shadow-image`, `shadow-navigation` |
| Type | `type-display`, `type-heading`, `type-button`, `type-navigation`, `type-name`, `type-label`, `meta` |
| Garment pictures | `bg-tile text-on-tile`. Light in both modes, so that black clothes stay visible |

Photos of clothes are never coloured, filtered or cut by a theme.

A new token needs an entry in `themes/tokens.ts`, a value in every theme or in `base.css`, and a class name in `app/globals.css`. A token that a theme does not define fails the check.

## Selection and storage

- **Preview.** `useTheme().preview()` changes the two attributes and nothing else. There is no request. Inputs, uploads and the scroll position stay. The change is one view transition of the page. With reduced motion there is none.
- **Cancel.** The button, leaving the page and a reload bring back the saved look.
- **Apply.** `applyAppearanceAction` checks both names against the registry and writes only the row of the signed-in person. When it fails, the saved look stays saved and the page offers another try.
- **Database.** `app.profiles` has `theme_id`, `appearance_mode` and `theme_updated_at` (migration `0012_appearance`). `theme_updated_at` is empty until a person has decided. Then the setup shows the choice, and older accounts see one hint on Today.
- **Cookie.** `outfitnoise-theme` holds for example `blush.light`. It is only for pages before the sign-in. With an account, the database decides. The sign-in writes the look of that account.
- **Other tabs** follow through a `BroadcastChannel`, other devices with their next page.
- **Unknown theme.** An id that the registry does not know becomes NOISE.
- **Offline page.** It reads the last look from the cache `outfitnoise-theme` and takes the colours from the registry.

The theme is not part of the style profile, of prompts or of permissions, and nothing derives a theme from personal data.

## Fonts

All files are in `public/fonts/v1`, with their licences (SIL Open Font License 1.1) in `licences/`. No request goes to another host. A page preloads the fonts of its own theme and of the logo. Other fonts load when a card or preview shows them. Every family has a local fallback with adjusted measures, so that nothing moves when the font arrives. Browsers keep the files for one year. Put changed files into a new folder, for example `v2`.

## Accessibility

- Text needs 4.5:1, control edges and focus need 3:1. `themes/tokens.ts` lists the pairs, `pnpm themes:contrast` measures them in both modes.
- The picker is a group of radio buttons. A check mark and an outline show the choice, not only a colour.
- Swiping in the preview is an addition. The buttons do the same.
- A theme must not remove the focus ring or make a target smaller.

## Performance

The CSS of all themes is in the one style sheet. The preview pictures are six small WebP files that only the picker loads. Budgets: `ci/performance-budgets.json`. They were not raised for the themes.

Measured on 2026-12-30: 15.3 KB of CSS per page, compressed, with a budget of 15 KB after rounding. So the file can grow by about 200 bytes. One theme costs about 0.8 KB, half of it because the build still translates `light-dark()` for browsers from before May 2024. **A seventh theme does not fit into the budget.** Then decide first: give up these old browsers, or raise the budget on purpose.

## Checks

| Command | What it proves |
| --- | --- |
| `pnpm themes:validate` | Contract, registry, fonts, licences, texts in both languages |
| `pnpm themes:contrast` | Readable colours in every theme and mode |
| `pnpm test:themes` | Registry and the checks themselves |
| `pnpm test:themes:a11y` | axe and width on ten pages in all twelve combinations, German on a phone, English on a desktop |
| `pnpm test:themes:visual` | Screenshots of all twelve combinations |
| `node ci/run.mjs e2e` | Also the journey in `tests/e2e/themes.spec.ts`: setup, preview, save, second device, second account, failure, offline |

The browser commands need a build first (`node ci/run.mjs build`). The weekly run adds Firefox, WebKit and more sizes. Change a reference picture only on purpose, look at it, and give the reason in the pull request.

## Adding a theme

This example adds `mono`.

1. Create `themes/mono/config.ts`:

   ```ts
   import type { ThemeDefinition } from "../types";

   export const mono = {
     id: "mono",
     name: "MONO",
     defaultMode: "light",
     previewColors: { light: ["#ffffff", "#f5f5f5", "#111111", "#111111"], dark: ["#111111", "#1c1c1c", "#ffffff", "#ffffff"] },
     fonts: { display: "Inter", heading: "Inter", body: "Inter", navigation: "Inter", metadata: "JetBrains Mono" },
   } as const satisfies ThemeDefinition;
   ```

2. Copy `themes/pure/theme.css` to `themes/mono/theme.css`. Change the selector to `[data-theme="mono"]` and the values.
3. Add `mono` to `THEMES` in `themes/registry.ts` and the import of the CSS file to `themes/index.css`.
4. Add `themes.mono.subtitle` and `themes.mono.description` to `messages/en.json` and `messages/de.json`.
5. A new font needs its files and licence in `public/fonts`, its faces and fallback in `themes/fonts.css`, and a line in `themes/fonts.ts`.
6. Run `pnpm themes:validate` and `pnpm themes:contrast` until both pass.
7. Build, then create the new reference pictures with `node ci/browser.mjs visual theme-visual-phone theme-visual-desktop-en --update`. Look at every picture.

No component, page, migration or test needs a change. An id has 2 to 20 small letters. To change a theme, start at step 6. To remove one, delete its folder and its entries. Its people then see NOISE.

## Decoration

A theme may have one small mark under page titles (`--ornament-*`) and one quiet texture behind the page (`--page-texture`). Both are tokens, drawn as data addresses or gradients. Keep the texture weak enough that text on it stays readable, and never put decoration on photos, inputs or dialogs.
