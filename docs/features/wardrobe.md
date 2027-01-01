# Wardrobe

The **Closet** holds a photo and the details of each piece. You find pieces by category, search, filters and favourites. **Statistics** shows what you really wear, and what has not been worn for 90 days.

![Closet with synthetic pieces](../assets/screenshots/en/closet-desktop.webp)

## Add pieces

- **Add → photo:** a photo and the category are enough for one piece.
- **Share with OUTFITNOISE:** on Android, the installed app is in the share menu. Photos and shop links from other apps open here, and you choose what happens with them. With an AI provider that understands pictures, a photo or a link can also be a look to [recreate](outfits.md#recreate-a-look-from-a-picture). It needs HTTPS.
- **Add → All pieces from an outfit photo:** nothing is stored before you save, and after that only the crop with the piece.
- **Before you save and afterwards** you can change everything the AI read: name, category, type, brand, size, fit, material, pattern, tags and notes. The base colour of the fabric, further fabric colours and the colours of a print are separate, each with a list and a free colour picker. Your notes stay in the app and never go to the AI. For a single photo, **Enter details first** opens the same fields before the upload.
- **Remove background:** the server removes a plain background, for example in shop pictures, itself, without AI and without cost. For other photos, an image model of your provider can help. For this, enter a "Model for background removal" that creates transparent pictures. Such a picture costs much more than an analysis and can take two minutes. The limit is 15 per hour and 40 per day.
- You see before and after side by side, and nothing is stored without your yes. AI can change details, so such pictures are marked. Your photo stays: **More → Show original photo** brings it back.

A photo can have 8 MB. The browser makes it smaller before the upload, and the server removes the metadata, for example the place where you took it.

![Pieces found in an outfit photo](../assets/screenshots/en/scan-desktop.webp)

## One piece

Open a piece to see its details. **Build an outfit with it** starts an [outfit](outfits.md#build-an-outfit-yourself) with this piece. All other actions are under **More**: change the details or the picture, analyse the photo, get data from the shop, crop, remove the background, delete.

## Change the picture

Open a piece → **More** → **Change picture**. Upload a new photo, or choose another picture from the shop if the piece has a shop link. All details and the wear history stay.

## When you wore it

Each piece shows the day when it was last worn, or that it was never worn. The day comes from the outfits that you record as worn, and from the pieces that you confirm after a [rating](outfits.md#rate-an-outfit).

## Where a piece is

Each piece is available, in the laundry or lent out. Only available pieces come up in a look. **Never wear** keeps a piece out of all suggestions.

## Recognition

Recognition needs a model that understands pictures, see [AI providers](../configuration/ai-providers.md). Its answers are suggestions: material, warmth and water resistance can only be estimated from a photo. What you changed yourself is not overwritten.
