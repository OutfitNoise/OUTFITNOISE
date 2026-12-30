# Product search

Two ways to fill in a piece that you own: from the page of a shop, or by an online search.

## From a shop link

Add → **Piece from a shop link**, or **Get data from the shop** on an existing piece. It works without AI and is free. OUTFITNOISE reads name, brand, material, colour, article number, the price in euros and up to 20 pictures from the product page. You browse all of them and choose the one for your closet. If there are several colours, you choose yours. On an existing piece, the shop fills only gaps. If the product is already in the closet, the app says so before you save.

The shop price is shown with its date. Only what you enter yourself counts as the purchase price, and you also enter your size yourself. Size and shop data go to no AI provider. Only the search words of the online search can contain lettering and article number, and you see them first. Some shops block the request. Then the link stays, and you choose a picture yourself. Shop pictures are usually protected by copyright: keep them in your closet and do not pass them on.

## Online search

It needs OpenAI, OpenRouter or a ChatGPT plan, see [AI providers](../configuration/ai-providers.md). It finds the product page of a piece that you already own.

- You start each search yourself. Only the words in the search field are sent, no photo.
- Your server opens each page itself, and results that do not exist are removed. If a shop blocks the request, the result stays only if the search tool named the page.
- If there is a photo, your vision model then compares up to five shop pictures with it. This is a second request. Nothing is selected automatically.
- Cost with an API key: up to three web searches per click, in addition to the tokens. Prices: [OpenAI](https://developers.openai.com/api/docs/pricing), [OpenRouter](https://openrouter.ai/docs/guides/features/server-tools/web-search).
- With a ChatGPT plan, a search counts towards the limit of the plan. OpenAI decides how often it searches the web for one click. OUTFITNOISE cannot limit that there.
- The same search shows the stored result for one week. The limit is 20 searches per hour and 60 per day.
- A search can take more than one minute. A proxy in front of the server should wait at least 180 seconds.
- For an outfit photo, one action searches for all new pieces, at most two at the same time. The app shows the number of pieces and the maximum number of searches first. You can stop it.

Search words and results stay in your database for 90 days, are part of the export, and disappear with the piece or the account. To switch it off: Settings → "Offer online search".
