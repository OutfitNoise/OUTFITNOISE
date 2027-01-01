# Changelog

All changes that people or operators notice. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), the versions follow [Semantic Versioning](https://semver.org/). Before an update, read [Updates and rollback](docs/deployment/updates.md).

Every stable version from 0.7.0 on has a release page on GitHub. The images of all versions stay available. The versions before 0.7.0 have no tag any more.

## [Unreleased]

## [0.17.0] - 2027-01-01

No migration. The database of 0.16.0 stays as it is.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:c05a05120c4a6d3332f20470a490ba269662add644a3d072208d18706bca6386`

### Added

- **Recreate a look:** Give the app a picture of a look, from your photos, the share menu or a link, for example to a pin on Pinterest. The AI rebuilds it from your own pieces in up to three ways and says piece by piece what matches, what is similar and what is missing. Use the look today, save it, open it in the builder or reserve it for an event
- With a provider that can search online, the app looks for a missing piece to buy

## [0.16.0] - 2027-01-01

This version contains the migration `0021_events`. A way back to 0.15.0 needs the backup.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:2fe7950bf8a64b260e719daca45c27c114bb2be47bb31365175a1853891111c4`

### Added

- **Later:** Beside **Today**, **Tomorrow** and **Week**, a new page shows your trips and events in one list, the next one first
- **A look for a date:** On **Later**, choose **New event**. Enter for example a wedding, up to about eleven months ahead, and reserve a look for it. Under **Outfits** and in the outfit builder, **For an event** reserves a look that you already have
- **Reminder:** If a piece of the look is lent out or in the laundry, **Today** and **Week** say so in time. **It is back** is right beside it
- A reserved look is never replaced. In the seven days before the event, other looks with the same pieces say what the pieces are reserved for. The closet says it too
- If the AI chooses your looks, it gets the name and the note of an event, but not the date

### Changed

- Trips moved from **Week** to **Later**. The old address `/reisen` leads there
- **Add** also begins an event or a trip, from every page
- On a phone, the titles **Today**, **Tomorrow**, **Week** and **Later** are a little smaller, so that they stay in one line

### Fixed

- With very large text on a small phone, the details of a piece in the closet wrap and no longer run past the edge

## [0.15.0] - 2026-12-31

This version contains the migration `0020_trips`. A way back to 0.14.0 needs the backup.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:06398bc066be11128bd17008c2a2800d9f702494a60e3396415e7301bed02444`

### Added

- **Pack for a trip:** On **Week**, choose **Plan a trip**. Enter the destination, the days (up to 14), the size of the bag and if you can do laundry there. The app chooses few pieces for many looks, with one look for each day by the weather at the destination
- **Packing list:** Every piece of the looks is on a list to tick off, with underwear, socks and other things to think of. Add your own entries and pieces, or remove them
- **On the trip:** **Today** and **Week** show the weather of the destination and suggest only the pieces in your bag
- **Pack with AI**, if the AI chooses your looks. It is one request for the whole trip. The AI does not get the name of the destination
- For trip days that no forecast covers yet, the app asks the weather archive of Open-Meteo (`archive-api.open-meteo.com`) for the same days of last year. This is a new recipient of the rounded coordinates of a destination. See [Data protection](docs/security/data-protection.md)

### Changed

- **Lighter looks on warm days:** Above 20 °C at midday, a layer that the weather does not need counts against a look. The app now suggests a pullover or a jacket on such a day only if the closet has nothing better

### Fixed

- With very large text on a small phone, the hint about the themes on **Today** broke after each letter

## [0.14.0] - 2026-12-30

This version has no migration.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:1bd81608eb16aaf9d28444e923aeeccdad702ec3a192a1d2eeeb2068c6efa795`

### Added

- **Own words for a day of the week:** On **Week**, tap the occasion of a day. There you choose the occasion and can write a note, for example *a wedding, outdoors*. The AI follows it when it plans the week. The rules of the app cannot read it, so a note alone changes no look

### Changed

- **Lists in the look of the theme:** Every dropdown list now has the colours, corners and font of the theme, with larger rows and a check mark. Before, the browser drew them. Firefox still draws its own list, in the colours of the theme
- Checkboxes, sliders, scrollbars, the sign of a closed part and the cross in a search follow the theme too

### Fixed

- With very large text on a small phone, some pages were wider than the screen: the title of **Today** and **Week**, long answers in the style questions, and some buttons and switches. Long words now break

## [0.13.0] - 2026-12-30

This version contains the migration `0019_week`. A way back to 0.12.1 needs the backup.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:6732156c1e43fc149e5b44e8c95abf4d9de6c02336a972e4ba03497ef29090c0`

### Added

- **Week planner:** **Today** has a third page, **Week**. **Plan the week** chooses one look for each of the next seven days, by the occasion and the weather of the day. No look comes twice and no top comes twice, as long as the closet is large enough. If it is not, the app says which day repeats
- **Swap days:** Two days exchange their looks. Occasion and weather stay with the date. What you choose, change or swap yourself stays when you plan again
- **My usual week:** One occasion per weekday, so that you say only once that Monday is for work
- **Plan week with AI**, if the AI chooses your looks: one request for all days that you have not decided yourself, rarely two. It never runs on its own, and on a planned day **Today** does not ask the AI again
- **Weather for a week:** The app loads the forecast for the whole week, still with one request. From the sixth day on, it says that the weather may still change

### Changed

- The rules of the app compare more warm looks in cold weather. Before, they could leave out the warmest coat before they had seen the complete look

### Fixed

- **Tomorrow around a clock change:** In the night in which the clocks change, **Tomorrow** could show today or skip a day
- **Password reset on the server console:** It ends all sessions of the account at once. Before, a session stayed open for as long as the clock of the app was behind the clock of the database

## [0.12.1] - 2026-12-30

No migration. The database of 0.12.0 stays as it is.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:1f7fecf0eabfdda1a8e7ea5e4a6e6142e2cf0fd3f90a0d609f317925226a762a`

### Fixed

- **ChatGPT plan:** The app reads the answers of OpenAI. They come without a content type, so 0.12.0 refused each one with "The provider ended the request with an error"
- **ChatGPT plan:** If the plan does not support the chosen model, the message says so
- When an AI provider ends a question with an error, the server log now names the status, and for a ChatGPT plan also the name of the error. It never contains the question, a photo or a key

## [0.12.0] - 2026-12-30

This version contains the migration `0018_chatgpt`. A way back to 0.11.1 needs the backup.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:ade6fc03f8efd9979d190d8cd550763a89075fa50990ac9c0c0845e0b1e31350`

### Added

- **Use your ChatGPT plan instead of an API key:** Settings → AI provider has a second way, for ChatGPT Plus and Pro. Requests count towards the limit of the plan and need no API credit. Each person connects their own plan. The online product search works with it too, only the background removal with AI still needs an API key. The app shows how to copy the address on a computer, on Android and on an iPhone. OUTFITNOISE never changes from the plan to the key by itself. [How it works](docs/configuration/ai-providers.md#use-your-chatgpt-plan)
- **Sign in with OpenRouter** instead of copying a key. OpenRouter creates the key, and you pay with your credit there. [How it works](docs/configuration/ai-providers.md#sign-in-with-openrouter)

### Fixed

- When a provider stops in the middle of an answer, the message now names the real reason, for example a reached limit

## [0.11.1] - 2026-12-29

No migration. The database of 0.8.0 stays as it is.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:c499b8263db1d2c728f4ba3c72751842cfb0ae8d3ed53821a6e6c619d8615aec`

### Fixed

- **Settings → General** notices a new version within 15 minutes. Before, it could say "This is the newest version" for up to 12 hours after a release

## [0.11.0] - 2026-12-29

No migration. The database of 0.8.0 stays as it is.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:52f847757fdd3962513e41be879f584042d61596cf4871c82f29203d6cab850f`

### Added

- **Share with OUTFITNOISE:** On Android, the installed app is in the share menu. A shared photo becomes a piece, is read as a whole outfit or gets a rating. A shared shop link waits in the form for shop links. Nothing is saved or sent to an AI provider before you choose. Apple devices do not offer this to web apps
- **Settings → General** says how the app gets onto the home screen of this device. Where the browser allows it, one button installs it
- A long press on the icon of the installed app leads directly to Add, Closet and Rate an outfit. The dialog before the installation shows pictures of the app

### Fixed

- With very large text, the signs of the bottom bar no longer reach into each other and past the edge of the screen
- Groq sees your pieces again when the AI builds looks from a closet with more than 60 pictures. It takes at most three pictures per question, so the app sends it the best 60 pieces on three sheets

## [0.10.0] - 2026-12-29

No migration. The database of 0.8.0 stays as it is.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:46363cdfbef8a4fc6fe3a07dfd5859ba90cbb9fc8d9dc1a4e49dcdf79a0115ff`

### Added

- The documentation at [docs.outfitnoise.app](https://docs.outfitnoise.app) is one tap away: in the sidebar on the desktop, in **Settings → General**, at the AI provider and at the page for the first account. The links open in your language

### Fixed

- The label of the image names the license, AGPL-3.0-only
- The page for the first account says where the setup code is with Docker Compose too, not only with Coolify
- The hint at the note of a day now says that Noise AI receives the note too when you write to it. The text about the memory no longer names “extra ideas”

### Removed

- The release workflow can no longer update a Coolify by itself. The operator updates every server by hand. The variables `COOLIFY_DEPLOY`, `COOLIFY_URL`, `COOLIFY_SERVICE_UUID`, `COOLIFY_TOKEN` and `PUBLIC_URL` in GitHub have no effect any more

## [0.9.0] - 2026-12-28

No migration. The database of 0.8.0 stays as it is.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:6b4148d44d82ae47872c0dd1c76aa550f97af721a2e3f699c153d907965d9f00`

### Added

- **Settings → General** shows the installed version. The operator also sees if a newer version is available. For this, the server asks GitHub at most every 12 hours. `UPDATE_CHECK=false` switches it off
- **Settings → General** leads to the Discord server of the project. It is a plain link, so nothing goes to Discord before you open it
- The log of the server says how long each answer of the AI provider took, and where the time for new looks went

### Changed

- Looks and ideas of the AI appear one by one, the first as soon as it is written. If your provider cannot do this, they still appear together
- An outfit no longer needs a jacket, not even when it is cold or wet. The AI and the rules of the app add one only where it fits. The button **Show a look without a jacket** is gone, because nothing has to be allowed any more
- The app asks the AI a second time only if fewer than two good looks are left, so new looks are often ready sooner

### Fixed

- A very long answer of an AI provider could keep the server busy for seconds

## [0.8.0] - 2026-12-27

This version contains the migration `0017_looks_with_photos`.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:ccf52b7ace4fd95b2796a1a54b89324b51197bd4921199eb21e47cfba8703e18`

### Added

- The AI can see small pictures of your pieces when it puts the looks for today and tomorrow together. Switch this on under Settings → AI: **Let the AI see your pieces**
- **Compare all** shows all looks of a day next to each other, with their explanations
- Build an outfit from one piece: add more pieces, let the AI complete the rest, and use the result today. Without AI, the rules of the app complete it

### Changed

- A piece in the closet shows one button, **Build an outfit with it**, instead of **Wear it today** and **Build a look with it**. All other actions are under **More**
- The AI suggests three to four looks instead of three. It works like a stylist: it plans different ideas, builds a look around the fixed piece, judges its own looks and leaves out the weak ones
- The AI gets more of what the app knows: prints and lettering, season, how you rated single pieces, more of your feedback and worn looks, and the whole style profile
- Today shows the explanation of the AI for each look
- The pictures of looks are laid out in the order of the body, larger and without pieces that cover each other

### Removed

- The button **Details are right** of a piece. Saving the details confirms them

### Fixed

- An outfit chosen under **Outfits** did not appear on Today while another piece was fixed for the day

## [0.7.0] - 2026-12-26

The first version under the GNU AGPLv3. The functions are the same as in 0.6.4. Who comes from 0.5.1 or older also gets the changes of 0.6.0 to 0.6.4, with the migration `0016_worn_garments`.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:66a7655a8ab418c526479642261305a6984372631db1c4f9832b6abda0ddc97a`

### Changed

- OUTFITNOISE is open source under the GNU Affero General Public License, version 3
- The main branch is called `main`

## 0.6.4 - 2026-12-25

No change in the app.

Image: `ghcr.io/outfitnoise/outfitnoise@sha256:3b25e4adccfd78e7a23d7d532e0c84c95140bf37bd526992821343160b678151`

### Changed

- The project lives in the organization [OutfitNoise](https://github.com/OutfitNoise/OUTFITNOISE). From this version on, images are under `ghcr.io/outfitnoise/outfitnoise`, the images up to 0.6.3 stay under `ghcr.io/panic-patrick/outfitnoise`

## 0.6.3 - 2026-12-25

Contains the change of 0.6.2, which was never published. No other change in the app.

Image: `ghcr.io/panic-patrick/outfitnoise@sha256:1f363cbd64c4e0d445ea6dc01f08c6642e14431c36f4781ec65044487bcf807f`

## 0.6.2 - 2026-12-25

### Security

- A prepared shop page with extremely long picture addresses can no longer keep the server busy

## 0.6.1 - 2026-12-25

Contains all changes of 0.6.0, which was never published. Migration `0016_worn_garments`: a way back to 0.5.1 needs the backup.

Image: `ghcr.io/panic-patrick/outfitnoise@sha256:2e4082faf7fc58c059bb3886b64cbaf2542faf45bb0b969fbb11f82535558b6d`

### Security

- A prepared shop page with a very large number of pictures can no longer keep the server busy

## 0.6.0 - 2026-12-25

Migration `0016_worn_garments`: a way back to 0.5.1 needs the backup.

### Added

- Documentation in `docs/`, with a complete reference of the environment variables, guides for backups and AI providers
- Guides for contributions and security reports, templates for issues
- After a rating, the app asks which recognised pieces you wore, and on which day. Nothing is recorded without your confirmation, and a rating also works without it
- Each piece in the closet shows the day when it was last worn
- The place search finds places while you type: cities, postcodes and addresses, with region and country
- All pictures of a product page to browse and choose from, up to 20
- **Change picture** on each piece: upload a new photo or take another picture from the shop. Details and wear history stay

### Changed

- The settings are grouped into tabs: General, Everyday & style, AI and Account
- The place search uses Photon (`photon.komoot.io`, data from OpenStreetMap) instead of Open-Meteo. The service gets only the text in the search field, from your server. The weather still comes from Open-Meteo. Who set an own `GEOCODING_URL` needs a service with the interface of Photon

### Fixed

- German postcodes no longer lead to places in the United States
- A photo that was already read no longer fails while saving when the phone takes back the access to the file. If a photo cannot be loaded, the message says so instead of naming the format

## 0.5.1 - 2026-12-23

Contains all changes of 0.5.0, which was never published. Migration `0015_real_world_details`: a way back to 0.4.0 needs the backup.

Image: `ghcr.io/panic-patrick/outfitnoise@sha256:d8bf2b1ddfb76784a5593e6a1185ac4d85b133195a355c3aa4dcd466de1eeeae`

### Added

- Colours of a print, fit and private notes for each piece
- Own occasion and a note for a rating, for example a concert
- Separate answers about fit for the upper and the lower body, several main styles, and more music styles to choose from
- Models of the AI provider in a list

### Changed

- Outfit photo and rating recognise pieces with the same instructions and the same picture size
- All details of a piece can be changed before and after saving

### Fixed

- Other pieces can be opened again after one was edited and saved
- A rating stays on the screen when the comparison loses the connection

## 0.4.0 - 2026-12-23

Migrations `0012_appearance` to `0014_ask_again_for_ai_looks`. Existing accounts keep their look.

Image: `ghcr.io/panic-patrick/outfitnoise@sha256:61ac42294e51879af8b26def97bb06e5f083d19cd7458860ec4495de11d8a71b`

### Added

- Six themes in light and dark, with a live preview: NOISE, BLUSH, VOGUE, PURE, EARTH and CHROME
- The AI provider can put the looks for today and tomorrow together

### Changed

- The setup asks for the language first, then the theme, then the AI provider
- The app asks each person again before the AI gets the data for the looks
- New package versions wait seven days before the project uses them

## 0.3.1 - 2026-12-23

Contains all changes of 0.3.0, which was never published. Migration `0011_languages`: a way back to 0.2.1 needs the backup.

Image: `ghcr.io/panic-patrick/outfitnoise@sha256:dc30115d93aed41ab3103d0011740ab2c038707f9a149894ed5cd34d9c033b9f`

### Added

- English and German interface. Each person chooses, also before sign-in
- Region, time zone, measures, temperature, date and time as a setting
- Errors, mails and the offline page in the language of the person

### Changed

- Colours, materials and similar values are stored independent of the language
- The technical documentation is in English

## 0.2.1 - 2026-12-22

Image: `ghcr.io/panic-patrick/outfitnoise@sha256:9433fa6e78fb194fd2ec08b494a84b9814c7c0abf9ec9b31c5d53ef469cbf6ad`

### Fixed

- The first message of a new person to Noise AI no longer fails
- A lost connection to the database no longer causes an unhandled error
- Unknown names of occasions and feedback are refused

## 0.2.0 - 2026-12-22

First stable version. The pre-release 0.2.0-rc.1 (`sha256:5b18e5607d28444bd7ac25d09d3769de96b635ab7b76a114af9126f2d93d60d3`) contains the same application.

Image: `ghcr.io/panic-patrick/outfitnoise@sha256:dcacf504afe304ca22ce509b3798f932239a4d1b720a048408de2bc89ccbd951`

### Added

- Wardrobe with photos, pieces from an outfit photo or from a shop link
- Outfits by weather and occasion, ratings and Wardrobe Check
- Style profile with Style DNA and Noise AI Memory
- Conversation with Noise AI
- Product search and background removal with an own AI provider
- Installation with Docker Compose or Coolify

[Unreleased]: https://github.com/OutfitNoise/OUTFITNOISE/compare/v0.17.0...main
[0.17.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.17.0
[0.16.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.16.0
[0.15.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.15.0
[0.14.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.14.0
[0.13.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.13.0
[0.12.1]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.12.1
[0.12.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.12.0
[0.11.1]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.11.1
[0.11.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.11.0
[0.10.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.10.0
[0.9.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.9.0
[0.8.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.8.0
[0.7.0]: https://github.com/OutfitNoise/OUTFITNOISE/releases/tag/v0.7.0
