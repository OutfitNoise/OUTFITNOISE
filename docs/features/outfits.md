# Outfits and ratings

## Today and tomorrow

**Today** shows one look large, laid out like clothes on a table: head and neck above, then the upper body, trousers or skirt below, shoes at the bottom, small things where they are worn. The other looks are below it, and **Compare all** puts all of them next to each other with their explanations. They fit the weather, the occasion and what is clean and at home. A jacket is never a must: it comes along when the weather or the look asks for one. Swap one piece, and everything else stays. **Worn today** enters the look into your history. **Tomorrow** plans the next day.

![Today with a look](../assets/screenshots/en/today-desktop.webp)

There are two ways to choose the looks:

| Way | How | Cost |
| --- | --- | --- |
| Rules of the app | Weather, occasion, style profile, feedback and history, calculated on your server | None |
| Your AI provider | Three to four looks from your available pieces, each with a short explanation. You switch it on under Settings → AI provider | One request per day, and one more after a change, rarely two |

## The week

**Today → Week** shows the next seven days, each with its date, weather, occasion and look. Nothing is planned until you choose **Plan the week**. This costs nothing and sends nothing to an AI provider.

![The planned week](../assets/screenshots/en/week-desktop.webp)

| State | Meaning | When you choose **Plan again** |
| --- | --- | --- |
| Open | The day has no look | It gets one |
| Planned | A proposal of the app or of the AI | It gets another one |
| Your choice | You chose, changed or swapped this look | It stays |
| Worn | Today, after **Worn today** | It stays |

- **No repeats:** No look comes twice, and what you wear on the skin (tops and dresses) comes once. Pullovers, trousers, shoes and jackets can return, if possible not on two days in a row. With a small closet, first a top returns and then a whole look. The day says so. Warm and dry counts more than variety, so your only winter coat can come every day.
- **Occasion:** Tap it to choose another one for this day. In the same place, a note says in your own words what you have planned, for example *a wedding, outdoors*. The note is the same as on the page of the day. The rules of the app cannot read it, so it changes no look on its own. The AI reads it when it plans the week or the day. **My usual week** sets one occasion for each weekday, and a single day can differ. Without it, the usual occasion of your style profile applies.
- **Swap:** Choose **Swap** on one day and then the other day. Only the looks change places. If a piece is not available on the other day, the app says so and changes nothing.
- **Clear** opens a day again. **Plan the open days** fills it.
- A tap on a day opens it like **Today**, with all looks, **Why?** and the exchange of one piece.
- The weather comes from the same forecast as for today. From the sixth day on, the page says that it can still change. A planned look never changes by itself. If the weather or a piece in the laundry no longer fits, the day shows a hint.

**Plan week with AI** appears if the AI chooses your looks. It is one request for all days that you did not decide yourself, rarely two, and it never starts by itself. The server checks every look by the same rules as the own plan. A day for which the AI finds nothing gets a look from the app. On a planned day, **Today** and **Tomorrow** do not ask the AI again. **New suggestions** still does.

## Build an outfit yourself

Open a piece in the closet and choose **Build an outfit with it**, or start without a piece under **Outfits**. Add as many pieces as you want. **Complete with AI** fills the free places and shows up to four ideas. Your own pieces stay in every idea. The ideas suit the occasion and weather of today. When the outfit is complete, choose **Use it today** or save it with a name.

- The AI completes outfits if you switched on **Outfits for today and tomorrow from the AI**. Each time is one request, rarely two. Without it, or if the provider does not answer, the rules of the app complete the outfit.
- **Use it today** makes the outfit the look of the day. If you started from a piece in the closet, this piece is fixed for the day, and new suggestions keep it.
- You can plan with a piece that is in the laundry and save the outfit. The app adds only pieces that are available.

## Rate an outfit

You choose an occasion or describe your own, for example "Metalcore concert", and can add what else matters, for example people, place or dress code. An outfit photo goes to your provider with profile, memory, learned preferences, weather, occasion, last looks and a selection of available pieces. You get a first impression, grades, the changes with the most effect, and the pieces in the photo.

The **Wardrobe Check** compares these pieces with the closet by colour, type, pattern, brand and fit. It assigns a piece automatically only if you confirmed it once before and no similar piece is close to it. In all other cases OUTFITNOISE asks. Nothing gets into the closet unless you save it.

After that, the app asks if you wore these pieces. You select the pieces and the day, today is filled in. The wear history changes only when you confirm, and you can leave the question open.

![Rating of an outfit photo](../assets/screenshots/en/rating-desktop.webp)

The words in this picture come from a test provider, not from a real model.

## What the AI can do

All of this is optional and uses your own [AI provider](../configuration/ai-providers.md). Answers come in the language that you chose.

| Function | Needs | What happens |
| --- | --- | --- |
| Recognise one piece | Vision model | Suggests category, colour, pattern, material, brand and lettering. You confirm |
| Read an outfit photo | Vision model | One request per photo. You decide for each piece: new, already there, or leave out |
| Rate an outfit | Vision model | First impression, grades, the best changes, and the pieces in the photo |
| Wardrobe Check | Vision model | Compares the pieces in a photo with your closet. At most one more request, only for uncertain pieces |
| Talk to Noise AI | Text model | Suggest a look, swap pieces, talk about a rating |
| Outfits for today and tomorrow | Vision model if it may see your pieces, otherwise text model | Puts together three to four looks from your available pieces, by your style profile, memory, feedback, weather, season and occasion |
| Plan the week | The same as for today and tomorrow | One look for each day that you did not decide yourself, all in one request |
| Complete an outfit | The same as for today and tomorrow | Fills the free places around the pieces that you laid out |
| Learn from pictures | Vision model | Suggests entries for Style DNA from up to six pictures |
| Search for products online | Text model with tools, at OpenAI, OpenRouter or with a ChatGPT plan | Finds the product page of a piece that you own |
| Remove background | Image model, API key of OpenAI or OpenRouter | Only if the server cannot do it without AI |

- **Outfits for today and tomorrow** need one request per day, and one more after a change of occasion, weather, note or fixed piece, or with **New suggestions**. The app keeps the looks for the day. If the provider does not answer, you see the reason, and you can ask for a look without AI. You switch this on or off under Settings → AI provider. Without it, the rules of the app choose the looks.
- **Let the AI see your pieces** is a switch of its own. It sends up to 100 small numbered pictures of your available pieces on contact sheets, so that the model knows prints, shades and cuts and not only their description. Groq takes at most three pictures per question, so it gets the best 60 pieces. It is off until you switch it on. If the model does not accept pictures, the text model answers with the descriptions.
- The model first plans different ideas, then judges its own looks and leaves out the weak ones. The app shows at most four, and fewer if only fewer are good. If its rules refuse too many of them and fewer than two good ones are left, it asks one more time and names the reasons.
- The first three good looks appear one by one, as soon as the model has written them, and keep their place. The best of the rest takes the last place at the end. You can already use a look while the others arrive. A provider that cannot answer in parts gives all looks at once. See [How long it takes](../configuration/ai-providers.md#how-long-it-takes).
- A fixed piece is in every look, and the look is built around it.
- With more than 40 available pieces of one kind, or 30 accessories, the app chooses which ones the model gets.
- When you swap one piece, the app offers the replacements itself, without a request.
- The server removes every suggested piece that is not yours, does not exist, or is not available at the moment.
- **Keep** fixes a piece in the conversation. The server refuses every suggestion that leaves it out.
- Memory suggestions and brands from a conversation count only after you agree.
- An invalid answer is corrected once with a second request. The app keeps the last 200 messages. **Start over** deletes the conversation. The limit is 60 messages per hour and 250 per day.
- The usage is under Settings → AI provider, counted in tokens as the provider reports them.
- The thresholds of the Wardrobe Check (0.92 certain, 0.70 possible) are in `lib/domain/recognize.ts`. They are initial values, not yet tested with real photos.

The quality of the answers with a real model is not yet tested systematically. See [Status](../development/status.md).
