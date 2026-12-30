# Status

Status of 2026-12-20, image `garderobe:0.1.0`, built only locally, if a section gives no other date. Each line is **reached**, **missed** or **not yet tested**. All measurements use synthetic clothes and a simulated browser. Real people, real phones and a real AI provider were not involved.

## Ambitious targets

| Target | Status | Evidence |
| --- | --- | --- |
| 1,000 pieces: collage and both alternatives in 95 of 100 runs under 1.5 s | **reached**, simulated | 100 of 100, p50 770 ms, p95 980 ms, 0 errors, 67 different first looks. Before the new design it was 573 and 673 ms. Today now also loads the last pieces and looks. [Measurements](evidence/performance.json), conditions in `tests/perf/run.mts` |
| Cold start, separate | measured, no target | 5 runs: p50 1.8 s, at most 3.2 s |
| Local reaction under 100 ms in 95 of 100 cases | **reached** for the shoe swap, other taps not measured | 100 of 100, p95 39 ms |
| From swap to "Worn today" in at most four inputs without a keyboard | **reached** | three taps, `tests/e2e` |
| Nothing else moves during the swap | **reached** | at most 1 px deviation allowed, `tests/e2e` |
| 10,000 reproducible cases without a foreign, blocked or duplicate piece, no empty answer in solvable cases | **reached** | 2 × 10,000 cases against a complete enumeration, `tests/unit/engine-vs-oracle.test.ts` |
| The suggestion follows the exchanged style profile | **reached**, synthetic | 100 of 100 days, never the same favourite. [Measurements](evidence/selection.json) |
| WCAG 2.2 AA | automatically **without a finding**, in total **not yet tested** | axe on 14 pages and 3 states. The app is only dark now. VoiceOver, TalkBack and a full keyboard check are missing |
| 9 of 10 manage it in 20 seconds | **not yet tested** | [Test plan B](test-plan.md) |
| 19 of 20 find the shoe change | **not yet tested** | Test plan C |
| 18 of 20 recognise their pieces from one metre | **not yet tested** | Test plan D |
| Two of three wins against a stylist | **not yet tested** | Test plan E |

## Languages, 2026-12-23

Migration `0011_languages`. How it works: [internationalization.md](internationalization.md).

| Target | Status | Evidence |
| --- | --- | --- |
| Every visible text exists in English and German | **reached** | 1465 messages in each file, 0 missing, no fixed text in 195 source files, `pnpm i18n:check` |
| No screen shows a bare key or the other language | **reached** | 14 screens in both languages, `tests/e2e/language.spec.ts` |
| Changing the language keeps input, step, address and session | **reached** | sign-in, style questions, settings, `tests/e2e/language.spec.ts` |
| The language follows the account to another device | **reached** | `tests/e2e/language.spec.ts` |
| Old German data becomes language-independent, own words stay | **reached** | `tests/db/language-upgrade.test.ts` |
| Mails, invitations, errors and the offline page in the right language | **reached** | `tests/integration`, `tests/e2e/language.spec.ts` |
| Layout and accessibility in English | automatically **without a finding** | 320 to 1440 px, axe, screenshots |
| AI answers in the language of the person | sent as a parameter: **reached**. Obeyed by a real model: **not yet tested** | only against a test provider |
| The texts read naturally | **not yet tested** | needs native readers, [Test plan H](test-plan.md) |

Limits:

- Prices stay in euros. OUTFITNOISE converts no currency.
- Names, subcategories, details, notes, memory, conversations and style names are content of the person. They keep the language in which they were written.
- The comparison of an English description with an older German one is weaker, because brand, lettering and free words can differ. Colours, patterns, materials and categories are language-independent.
- Addresses such as `/schrank` stay German, so that bookmarks and links keep working.
- The step back to 0.2.1 needs the backup from before the update.

## Style profile, phase 1

| Target | Status | Evidence |
| --- | --- | --- |
| Questions once, can be paused, continued and changed one by one | **reached** | `tests/e2e` |
| Body data leaves the server only after approval | **reached** | `tests/db/style.test.ts`, `tests/unit/style-profile.test.ts` |
| No mixing between accounts, also not in the data export | **reached** | `tests/db/style.test.ts`, `tests/e2e` |
| A real AI model respects profile and memory | **not yet tested** | only tested against a test provider |
| The outfit rating uses profile and memory | **reached** | `tests/db/wardrobe-check.test.ts` |

Limits: the export contains no photos. Fit, goals, music and accessories affect only the looks of the AI, not the selection without AI. The times above are from before the style profile.

## Rating and Wardrobe Check, phase 2

| Target | Status | Evidence |
| --- | --- | --- |
| Only own, available pieces in suggestions | **reached** | `tests/unit/ai/schemas.test.ts`, `tests/db/wardrobe-check.test.ts` |
| No piece without confirmation, no assignment without an earlier confirmation | **reached** | `tests/unit/recognize.test.ts`, `tests/db`, `tests/e2e` |
| A rejection and "never ask again" take effect at the next photo | **reached** | `tests/db/wardrobe-check.test.ts` |
| At most one second request per rating | **reached** | `tests/db/wardrobe-check.test.ts` |
| Compare similar pieces in the picture when an outfit photo is read | **reached** | `tests/db/wardrobe-check.test.ts`, `tests/e2e` |
| Hit rate on real photos, thresholds 0.92 and 0.70 | **not yet tested** | only artificial values |
| Quality of the rating and the picture comparison with a real model | **not yet tested** | only against a test provider |

## Conversation with Noise AI, phase 3

| Target | Status | Evidence |
| --- | --- | --- |
| Fixed pieces stay, a swap changes only one piece | **reached** | `tests/unit/chat.test.ts`, `tests/db/chat.test.ts`, `tests/e2e` |
| Only own and wearable pieces, also if the closet changes during the answer | **reached** | `tests/db/chat.test.ts` |
| No memory entry and no brand without consent | **reached** | `tests/db/chat.test.ts`, `tests/e2e` |
| A repeated request costs nothing, an error leaves no half conversation | **reached** | `tests/db/chat.test.ts`, `tests/e2e` |
| Quality of the answers with a real model | **not yet tested** | only against a test provider |
| Virtual keyboard on real phones | **not yet tested** | only in the browser with phone sizes |

## Inspiration pictures, phase 4

| Target | Status | Evidence |
| --- | --- | --- |
| Up to six pictures in one request, none stored | **reached** | `tests/e2e` |
| Only answers that the style profile knows, and only after consent | **reached** | `tests/unit/inspiration.test.ts`, `tests/db/style.test.ts`, `tests/e2e` |
| What the profile rejects is not overwritten silently | **reached** | `tests/unit/inspiration.test.ts` |
| Hit rate with a real model and real pictures | **not yet tested** | only against a test provider |

## Comparison of the selection methods

The same synthetic wardrobe, the same 100 days. "Hits": one of the three suggestions pleases a simulated person who likes tone on tone and three favourite colours. The profile knows both wishes. So the number shows that preferences arrive, not that the style is good. The wearing history was empty.

| Method | Pieces | Hits | Swaps per day | Variety (positions) | p95 |
| --- | --- | --- | --- | --- | --- |
| Rules only | 20 | 14 | 4.25 | 4.35 | 8 ms |
| Personalised | 20 | 100 | 0 | **3.71** | 19 ms |
| Rules only | 200 | 84 | 0.71 | 4.82 | 128 ms |
| Personalised | 200 | 100 | 0 | 5.00 | 153 ms |
| Rules only | 1,000 | 99 | 0.05 | 5.00 | 362 ms |
| Personalised | 1,000 | 100 | 0 | 5.00 | 393 ms |

**Chosen: personalised. Counterexample:** in a small wardrobe the three suggestions become more similar to each other. With 200 pieces, only 30 instead of 37 different pieces get into the favourite in 100 days. Whoever looks for variety is better served with rules only there.

**New order by AI:** the technology is tested (a new idea is added, invented ids are removed, silence delays nothing). Quality and cost are **not yet tested**, this needs a real provider. This also applies to the looks with pictures of the pieces.

## A morning when everything fails

Checked once on 2026-12-20 with the design of that time: the AI was silent, the weather service was down and the shoes were lent out. The look was there after 0.4 s. The weather was three hours old and said so. The app did not enter the lent shoes, it offered a replacement. Weather and AI were replicas. The same cases are in `tests/e2e`.

## More checks

| Area | Result | Command |
| --- | --- | --- |
| Unit and database | 188 passed | `pnpm test`, `pnpm test:db` |
| Flows in the browser against the finished image | 25 passed, among them 9 pages in 10 screen sizes | `pnpm test:e2e` |
| Operation drill | 9 steps passed | `pnpm test:ops` |

Newer numbers and coverage are in [ci-cd.md](ci-cd.md).

## Found and fixed

| Problem | Solution |
| --- | --- |
| Selection with 1,000 pieces took 1.2 s | Ratings are remembered, the same results in 0.2 s |
| A pullover without a shirt counted as incomplete | Own template "trousers, pullover, shoes" |
| A dead shop link led to the category page, the shop logo would have become the preview picture | Only pages that identify themselves as a product |
| Pieces without details never counted as "already there" for an outfit photo | They are shown as possible matches |
| A closed window discarded the paid result of an outfit photo | It waits in the closet until you save or discard it |
| At 320 px, "Entered for today" in two lines covered the end of the page | Text wraps, the button stays next to it |
| Navigation and header ran out of the picture at 200 % font size | The label grows only to the width of its field |
| After "is lent out", only a reload helped | Button "View replacement" |
| At 200 % font size the page ran out of the picture | Lines wrap |
| Too little contrast in dark mode | Lighter secondary text |
| A long message pushed labels under the bar | Shorter text |
| Landscape on the phone: two bars covered half of it | The action bar scrolls along there |

## Smart Product Discovery, phase 1

Migration `0008_products`. What it does: [product-search.md](../features/product-search.md).

| Target | Status |
| --- | --- |
| Lettering and (also for a single photo) brand are read and used in the comparison | reached with a simulated AI, with a real model **not yet tested** |
| Shop link as its own way, also for existing pieces | reached |
| Several pictures, colour variants without mixed details, article number, GTIN | reached for pages with Schema.org data |
| The shop price does not become the purchase price | reached. Prices stored earlier cannot be told apart and stayed |
| Note about an existing product | reached: same page, GTIN or article number in the same shop, never for another colour |
| Purchase date | not built, no function uses it |

## Smart Product Discovery, phase 2

Migration `0009_product_search`.

| Target | Status |
| --- | --- |
| Online search through `/responses` of OpenAI and OpenRouter | reached according to the provider documentation against a replica. With a real key, real cost and real hit quality **not yet tested** |
| No invented products | reached: the server reads each page itself. Blocked pages count only if the search tool names them |
| No photo in the search, words visible first | reached |
| Picture comparison in words instead of percentages, no automatic selection | reached, accuracy **not yet tested** |
| Limit the cost | reached: at most 3 searches per click, limit per hour and day, the same search stored for one week, counter |
| "None of these" | reached: rejected pages do not come back for the piece |

## Smart Product Discovery, phase 3

Migration `0010_cutouts`.

| Target | Status |
| --- | --- |
| Search for all new pieces of an outfit photo with one action | reached: number and maximum cost first, own state per piece, can be stopped, continues with a closed sheet |
| Background removal without AI for a plain background | reached. White pieces on white do not succeed reliably, the preview shows it |
| Background removal with AI | reached according to the provider documentation against a replica. With a real model, cost and picture accuracy **not yet tested** |
| Before and after, the original stays, AI picture marked | reached |
| Background removal during the import | not built, works afterwards on the saved piece |
| Error fixed: the check for transparency read the red channel | reached, with a test |
| The limit applies before foreign pictures are loaded | reached (note from the security check) |

## Issues from real-world testing

Migration `0015_real_world_details`.

| Target | Status |
| --- | --- |
| Other pieces open again after one was edited and saved | reached, with a test in Chromium and WebKit. Cause: after a refresh and a step back, Next.js no longer follows `history.pushState`. `components/use-query.ts` reads the address itself |
| All details can be changed before and after saving | reached for a photo, a shop link and an outfit photo |
| Base colour, further fabric colours and print colours apart, more patterns | reached |
| Scan and rating find the same pieces | same instructions and same picture size (1536 px) for both, tested against a replica. Quality with a real model **not yet tested** |
| Models from a normal list | reached |
| Own occasion and context for a rating | reached |
| Fit of upper and lower body apart, several answers, visible type of choice | reached. Whether people understand the texts is **not yet tested** |

## ChatGPT plan instead of an API key, 2026-12-29

Migration `0018_chatgpt`. One sign-in with a real ChatGPT account was tested with a separate program that sent the same requests, only with drawn clothes. The tests of the app itself run against a replica of the sign-in and of `/responses` (`tests/support/mock-chatgpt.ts`).

| Target | Status |
| --- | --- |
| Sign-in with the copied address, on a computer | reached with a real account, since 2026-12-30 also in the app itself. On a phone **not yet tested** |
| Connection test in the app with a real account: text and picture | reached on 2026-12-30 with 0.12.1. In 0.12.0 it failed: OpenAI sends its stream without a content type, and the replica had sent one. The replica now answers like the real one |
| Requests over the plan: text, picture, recognition of a piece, looks from 100 pieces with five contact sheets | reached with a real account: 2.7 s, 2.0 s, 8.5 s and 26.3 s, one request each. Five of five looks used only existing pieces |
| Outfit scan, rating, conversation, Wardrobe Check | reached against the replica. With a real account **not yet tested** |
| The built image and the real OpenAI | reached: an invented code is refused, and the app explains it |
| Renewal and end of the access | reached with a real account and against the replica, also with two requests at the same time. Two first sign-ins side by side: the older access is ended at OpenAI, only against the replica |
| Limit of the plan reached | reached against the replica, before and in the middle of an answer. With a real account **not yet tested** |
| Never from the plan to the API key without the decision of the person | reached, with a test in the browser |
| Online search over the plan | reached against the replica. With a real account only the search tool itself was tested, in the separate program: one search, 14.9 s. Region, pictures and hit quality **not yet tested** |
| Guide for copying the address on a computer, Android and iPhone | reached, the browser of the device decides which one is open. On real phones **not yet tested** |
| Background removal with AI over the plan | not possible, OpenAI does not offer pictures as an answer there. It needs an API key |

## Sign-in at OpenRouter instead of copying a key, 2026-12-29

| Target | Status |
| --- | --- |
| Sign-in that leads back, and a code to copy where OpenRouter cannot lead back | reached according to the provider documentation against a replica (`tests/support/mock-provider.ts`). The built image also reached the real OpenRouter, which refused an invented code as expected. With a real account **not yet tested** |
| Only in the browser that began it, once and for ten minutes | reached, with tests |
| Choice between key and ChatGPT plan stays with the person | reached: a new key does not switch a plan off |

## Open

- `arm64`. Manual updates on a real Coolify work, as the operator reported
- iPhone, Android, installed app
- Sending through a real SMTP server
- Recognition quality of real photos, also how exact the crops of outfit photos are: only tested with a simulated AI so far
- Not every shop gives out its product page. Two real product pages were read, one shop page did not answer
- `BG_REMOVAL_URL`: own background removal service not built, optional according to the specification
- At 320 px width, the swap field covers a part of the shoes
- Old photos are not encrypted again at a key change
