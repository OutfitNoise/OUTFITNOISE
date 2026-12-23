# OUTFITNOISE – Smart Product Discovery & Wardrobe Import

## 1. Task

Extend the existing application with intelligent product recognition,
automatic online product search, visual product comparison and a following
import into the personal wardrobe.

The goal is to recognise garments in user photos, to identify pieces that
already exist, and to find product information that is as exact as possible and
high-quality original product pictures on the internet for missing pieces.

In the end, the user decides which piece is taken over.

First analyse the existing project architecture, AI integration, database
structure and upload processes.

Respect in particular:

- AGENTS.md
- DESIGN.md
- LOGO.md
- Existing internationalization
- Existing authentication
- Existing AI configuration
- Existing clothing management
- Existing outfit rating
- Existing concepts for privacy and permissions

Integrate the function into the existing state of development.

Do not rebuild the application from scratch.
No unnecessary additional dependencies.
No additional local AI models.
No additional mandatory Docker containers.
No additional mandatory API providers.

The application stays completely installable as self-hosted software.

## 2. Existing AI Configuration

Use the existing API credentials of each user and the text and image models
that are already configured.

Extend the existing provider abstraction with the necessary capabilities.

Necessary capabilities:

- Text Generation
- Image Understanding
- Structured Outputs
- Web Search
- Image Search
- Visual Product Comparison
- Optional Image Editing

Check for each provider and each configured model which capabilities are really
supported.

Do not assume from a model name alone that a function is available.

With OpenAI, use the Responses API with the web search tool and supported image
search, if possible.

Use the current official API documentation.

No invented API endpoints, model names or parameters.

A text-based product search with a following visual check is the preferred
standard process.

A real reverse image search can be added later as an optional provider.

No additional API key may be necessary for the basic function if the existing
provider supports the necessary capabilities.

## 3. Entry Points

Smart Product Discovery must be reachable from several existing areas of the
application.

### Outfit rating

After the analysis of an outfit photo:

- Recognise all visible garments.
- Recognise all visible accessories.
- Compare them with the personal wardrobe.
- Assign pieces that already exist.
- Offer unknown pieces for the online search.

### Add a garment

When single garments are photographed or uploaded:

- Analyse the garment.
- Check for duplicates.
- Search for matching online products.
- Present the results for selection.

### Wardrobe

Additional actions for existing pieces:

- Search for the product online
- Update the product picture
- Complete the product information
- Find the original product
- Add a product link

### Quick actions

Extend the existing quick action menu sensibly with:

- Scan an outfit
- Scan a garment
- Import a product link
- Search for a product online
- Upload a photo
- Add by hand

Avoid redundant actions and respect the existing navigation concepts.

## 4. Intelligent Clothing Detection

Analyse uploaded pictures with the existing vision-capable model.

Recognise every garment that is really visible separately.

Support in particular:

- T-shirts
- Band shirts
- Graphic shirts
- Shirts
- Hoodies
- Zip hoodies
- Sweatshirts
- Pullovers
- Jackets
- Coats
- Vests
- Jeans
- Cargo trousers
- Cloth trousers
- Shorts
- Skirts
- Dresses
- Sneakers
- Boots
- Other shoes
- Caps
- Beanies
- Belts
- Necklaces
- Bracelets
- Rings
- Watches
- Bags
- Backpacks
- Glasses
- Socks
- Other accessories

Consider layering, partly covered clothes, different light conditions and
mirror selfies.

For each recognised piece, extract if possible:

- Category
- Subcategory
- Brand
- Model name
- Product line
- Product type
- Main colour
- Secondary colours
- Colour distribution
- Pattern
- Cut
- Fit
- Material features
- Collar shape
- Sleeve length
- Type of fastening
- Logos
- Lettering
- Prints
- Embroidery
- Graphic elements
- Position of the prints
- Striking details
- Characteristic features
- Estimated bounding box
- Uncertainty of the recognition

Recognise visible texts and use them for the later product search.

For band shirts, for example:

- Band name
- Album name
- Song title
- Tour name
- Tour year
- Merch collection
- Lettering
- Characteristic illustrations

Unknown information stays null.

No invented brands, materials, product names or sizes.

Distinguish between:

- Properties that are really visible
- Probable properties
- Assumed product information
- Confirmed product information

### Example of a structured recognition

{
  "detectionId": "item-01",
  "category": "t_shirt",
  "subcategory": "band_shirt",
  "brand": "Paleface Swiss",
  "productName": null,
  "primaryColor": "black",
  "secondaryColors": ["white"],
  "fit": "oversized",
  "visibleText": [
    "Paleface Swiss"
  ],
  "distinctiveFeatures": [
    "Large front graphic",
    "White embroidered lettering",
    "Black fabric"
  ],
  "material": null,
  "size": null,
  "confidence": 0.87,
  "boundingBox": {
    "x": 0.18,
    "y": 0.12,
    "width": 0.64,
    "height": 0.46
  }
}

Store bounding boxes normalised between 0 and 1.

Validate the coordinates before the image processing.

## 5. Existing Wardrobe Matching

Before every online search that costs money, the personal wardrobe must be
checked first.

Compare recognised clothes with pieces that already exist.

Criteria for the comparison:

- Product id
- Article number of the manufacturer
- Original product URL
- Brand
- Model
- Category
- Colour
- Colour variant
- Pattern
- Print
- Fit
- Striking details
- Existing product pictures
- Earlier confirmed assignments

Use existing metadata for a first selection of candidates.

If several matches are possible, run a visual comparison with the configured
vision model.

Status:

- matched
- possible_match
- missing
- uncertain
- ignored

With an unambiguous assignment, no new online search is necessary.

With unclear assignments, the user must be able to decide.

Consider different colour variants of the same model and identical garments
that exist several times.

Prevent unintended duplicates.

## 6. Smart Search Query Generation

Automatically generate optimised search queries for unknown garments.

Use the recognised visual features for this.

Order search queries by how much they say.

### Examples

Paleface Swiss Stitched Cursed Shirt Black

Paleface Swiss black graphic shirt white embroidery

Paleface Swiss official merchandise black oversized shirt

Hollister straight cargo pants black men's

Vans Sk8 Hi MTE black winter sneakers

Carhartt WIP black embroidered logo hoodie

Create several search variants, depending on the recognised features:

- Brand and product name
- Brand and category
- Brand and colour variant
- Brand and recognised lettering
- Brand and print description
- Article number of the manufacturer
- Collection and year of release
- German search query
- English search query
- Official manufacturer or merch shop

Start with the most promising search query.

Extend the search only if no sufficiently matching results are found.

Limit the number of search queries per garment.

Default:

- At most 3 search queries per piece
- At most 10 candidates per search query
- At most 5 visually checked final candidates

The limits must be configurable in one central place.

Recognised brands and personal corrections of the user have priority over
assumptions of the AI.

Do not transmit personal information, names, body data, profile information or
complete outfit photos in search queries.

## 7. Online Product Search

Implement a product search on the server.

Use, as far as the current AI provider supports it:

- Web search
- Image search
- Structured search results
- Product pages
- Official manufacturer pages
- Public product catalogues
- Structured product metadata

With OpenAI, use the Responses API and the officially supported search
functions.

Process the real search results and sources from the tool responses.

Do not rely only on URLs that the language model creates in the answer text.

### Priority of the sources

1. Official manufacturer
2. Official brand shop
3. Official merchandise shop
4. Authorised retailer
5. Established fashion online shop
6. Other trustworthy product pages
7. Second-hand platforms as an optional addition

Also consider sold out or older products.

The piece does not have to be available for purchase any more.

This is primarily product recognition for clothes that the user already owns.

Availability and sales price are secondary criteria.

### Requirements

- No invented products.
- No invented URLs.
- No placeholder pictures.
- No unchecked product data generated by AI.
- No use of private or protected shop areas.
- No circumvention of access restrictions.
- Respect terms of use and permitted use of pictures.
- Store sources in a traceable way.
- Merge duplicate search results.

A complete outfit rating must also be possible without successful online
results.

## 8. Product Metadata Extraction

Preferably extract available product information from structured data of the
product page.

Order:

1. Schema.org Product
2. JSON-LD
3. Open Graph
4. Structured product metadata
5. Content that is really visible on the product page
6. AI-supported interpretation of existing information

Support the following data if possible:

- Product name
- Brand name
- Manufacturer
- Article number of the manufacturer
- SKU
- GTIN
- EAN
- Model
- Collection
- Year of release
- Product category
- Subcategory
- Colour name
- Colour code of the manufacturer
- Material composition
- Fit
- Care instructions
- Available sizes
- Product description
- Product pictures
- Front view
- Back view
- Detail pictures
- Current price
- Recommended retail price
- Currency
- Product URL
- Original picture URL
- Retailer
- Time of the request

Unknown fields stay null.

Distinguish explicitly between:

- Current sales price
- Original sales price
- Real purchase price of the user
- Available sizes
- Real size of the user

The purchase price and the personal clothing size must not be taken over
automatically from general product information.

Store the origin of important product information.

## 9. Visual Product Verification

For the most interesting search results, run a second visual comparison with
the original garment.

If possible, compare a suitable crop of the user photo with the product
pictures that were found.

Use Sharp for:

- Correction of the orientation
- Cropping
- Resizing
- Compression
- Format conversion
- Removal of unnecessary EXIF metadata

Use no local AI models.

Check the following features:

- Manufacturer and brand
- Product category
- Colour variant
- Cut
- Silhouette
- Logo
- Position of the logo
- Lettering
- Print motif
- Position of the print motif
- Pattern
- Seams
- Pockets
- Zips
- Buttons
- Laces
- Shape of the sole
- Individual details

Consider:

- Different perspectives
- Different lighting
- Mirrored photos
- Partly covered garments
- Worn and unfolded clothes
- Different product presentations
- Changes through age and use

A garment must not be classified as identical only because colour and category
are the same.

### Matching results

- exact_candidate
- likely_match
- possible_match
- similar_product
- rejected

Distinguish an identical product variant from a similar replacement product.

A black shirt with another print is not an exact match.

An identical model in another colour is not an identical product variant.

### Confidence handling

Use an internal combined rating of visual similarity, metadata and quality of
the source.

Treat AI confidence values as a heuristic estimate.

By default, show understandable labels:

- Very likely
- Likely
- Possibly
- Similar piece

Show precise percentages only when the matching was sufficiently calibrated
with real test data.

Also show a short reason.

Example:

"Brand, front print and lettering match.
The back is not visible in your photo."

## 10. Product Selection UI

Create a new reusable interface to select matching products.

Internal component name:

ProductMatchPicker

The interface must be integrated into the existing OUTFITNOISE design language.

### Mobile

- Fullscreen sheet or large bottom sheet
- Sticky header
- Original crop of the garment
- Product pictures that were found
- Two product cards per row
- Possibility of a detail view
- Sticky confirmation area
- Consideration of the safe area
- No overlap with the bottom navigation

### Desktop

- Generous dialog or integrated detail view
- Original photo on the left
- Search results on the right
- Three to four product cards per row
- Direct visual comparison

### Product match card

Each product card contains:

- Product picture
- Product name
- Brand
- Colour variant
- Match status
- Short reason
- Source
- Link to the product page
- Selection

Highlight the best match visually.

No automatic confirmation of a search result.

### Available actions

- Take over this piece
- View product details
- Compare pictures
- Show more results
- Edit the search
- Search again
- Enter a product link
- None of these pieces
- Use own picture
- Add by hand
- Skip

All texts must come from the existing internationalization.

## 11. Product Image Import

After the deliberate selection of a product, the user should be able to decide
which product picture is used as the main picture.

For pictures that are available and may be used, support:

- Cut-out product view
- Front view
- Back view
- Side view
- Detail view
- Alternative product photos

### Priority

1. Original product without a person on a transparent background
2. Original product without a person on a neutral background
3. Cut-out picture of the manufacturer
4. Product photo on a model
5. Own photo of the garment
6. Original crop of the outfit photo
7. Optional generatively edited picture

Avoid pictures with watermarks, disturbing texts, price labels or several
different products.

Watermarks must not be removed.

### Image processing

For a permitted import:

- Fetch the picture on the server.
- Validate the real picture format.
- Check the maximum file size.
- Check the maximum number of pixels.
- Correct the orientation.
- Keep the transparency.
- Remove unnecessary metadata.
- Keep the aspect ratio.
- Create a WebP version.
- Create a thumbnail.
- Document the original source.
- Assign the picture privately to the user.

Recommended output sizes:

- Thumbnail: at most 320px
- Grid: at most 640px
- Detail view: at most 1400px

Do not upscale small original pictures artificially.

Use existing storage and image processing functions.

No permanent dependency on external hotlinks for pictures that were imported
locally.

### Picture rights

A successful product search is not an automatic permission to use product
pictures.

Respect the rights and terms of use of the picture source.

If a local copy is not permitted or the necessary permission is unclear, offer
the product link, an own photo or the original crop instead.

Do not create a public collection of foreign product pictures or one that is
shared between users.

## 12. Background Removal

Generative image editing should only run when it is really necessary and the
user wants it.

First check:

- Is the picture already transparent?
- Is a suitable cut-out product picture available?
- Is the existing background already neutral?
- Is a simple crop enough?
- Can the picture be taken over unchanged?

If one of the existing pictures is suitable enough, do not run an additional
generative edit.

### User options

- Use the original picture
- Remove the background
- Crop the picture
- Choose another product picture
- Upload an own photo

For an optional AI image edit, use only the image model that is already
configured, if it supports the necessary function.

Do not install local AI services.

Do not integrate mandatory additional API services.

### Preservation of the original product

With every image edit, the following must be preserved if possible:

- Original colour
- Fabric structure
- Cut
- Seams
- Logos
- Prints
- Lettering
- Embroidery
- Pattern
- Proportions

Mark generatively edited pictures as such.

Keep the original picture if storing it is permitted.

Before saving, offer a preview with a before and after comparison.

## 13. Import by URL

Also implement a direct product import by URL.

The user can paste a product link of a supported online shop.

Example flow:

1. Paste the product link.
2. Validate the URL.
3. Fetch product information on the server.
4. Extract metadata.
5. Show available product pictures.
6. Choose the colour variant.
7. Choose the personal size.
8. Optionally add purchase price and purchase date.
9. Check for duplicates.
10. Confirm the import.

For product pages with several variants:

- Recognise variants.
- Show colour variants separately.
- Assign pictures to the selected variant.
- Do not mix in information of other variants unchecked.

First support publicly available product pages with standardised metadata.

Avoid special solutions for single providers as long as a generic
implementation is enough.

If a product page cannot be read, offer a manual import.

## 14. Integration into the Outfit Rating

The product search must be integrated seamlessly into the existing outfit
rating.

Example:

WARDROBE CHECK

8 garments recognised
5 already there
1 possible match
2 new garments

For existing pieces:

- Show the product picture
- Show the name of the piece
- Direct link to the wardrobe
- Correct a wrong assignment

For possible matches:

- Offer existing pieces for selection
- Comparison view
- Confirm as identical
- Treat as a separate piece

For unknown garments:

- Show the original crop
- Search online
- Add by hand
- Ignore

### Group action

Implement one action:

"Search for all missing pieces"

Before the start, show how many pieces will be searched for.

Respect the user settings and possible additional API costs.

Every garment gets its own search status.

- pending
- searching
- comparing
- results_available
- no_results
- failed
- selected
- imported
- skipped

The user can confirm pieces one by one or import several selected pieces
together.

Running or failed product searches must not block the outfit rating.

## 15. User Preferences

Extend the existing settings with the area:

SMART PRODUCT DISCOVERY

### Online product search

- Search automatically
- Ask before each search
- Disabled

Default: ask before each search

### Picture source

- Prefer pictures of the manufacturer
- Prefer own photos
- Choose every time

### Background removal

- Automatically if necessary
- Ask first
- Disabled

Default: ask first

### More settings

- Prefer original product pictures
- Consider alternative retailers
- Consider second-hand results
- Consider sold out products
- Search region
- Preferred currency
- Maximum number of search results
- Maximum number of search queries per piece
- Automatic image optimisation
- Allow generative image editing

The online product search is independent of general shopping recommendations.

A user can disable shopping recommendations and still identify clothes that they
already own online.

## 16. Persistent Product Knowledge

Store confirmed product assignments per user.

If a user confirms, for example, that a recognised shirt is a certain Paleface
Swiss model, this information must be considered in future outfit ratings.

Store if possible:

- Confirmed brand
- Product name
- Article number of the manufacturer
- Product URL
- Colour variant
- Characteristic features
- Confirmed visual assignment
- Manual corrections of the user
- Rejected product assignments
- Origin of the information
- Time of the confirmation

Use this information for future matching processes.

Do not present rejected matches as the best match again without new relevant
information.

No additional AI training processes are necessary.

## 17. Database

Analyse the existing database schema.

Extend existing structures instead of introducing unnecessary parallel tables.

Possible additional entities:

- product_searches
- product_search_results
- product_matches
- wardrobe_product_sources
- wardrobe_item_images
- product_import_jobs
- product_match_feedback
- product_discovery_settings

Possible additional fields of existing garments:

- product_name
- manufacturer
- manufacturer_sku
- gtin
- colorway
- source_url
- source_domain
- image_source_url
- image_origin
- import_method
- match_status
- match_confidence
- metadata_source
- user_verified
- verified_at
- last_product_search_at

For image_origin, distinguish:

- user_upload
- outfit_crop
- manufacturer
- retailer
- ai_edited
- ai_generated

All personal data and assignments must be stored strictly per user.

With Supabase:

- Row Level Security
- Private storage buckets
- Signed URLs
- Versioned migrations
- Access checks per user

Never overwrite manually corrected fields without asking.

## 18. Security and Privacy

Because external URLs and product pictures are processed, a secure import
architecture on the server is necessary.

### URL security

- Accept only supported HTTP and HTTPS URLs.
- Block private and internal network targets.
- Block localhost and link-local addresses.
- Block cloud metadata endpoints.
- Validate DNS resolution and the real target address.
- Validate redirects completely again.
- Limit the number of redirects.
- Limit download sizes.
- Implement timeouts.
- Do not forward foreign cookies or credentials.
- Do not accept unchecked SVGs as product pictures.
- Check the MIME type and the real file content.
- Do not render external scripts or HTML content directly.

### Prompt injection protection

Treat all external web pages, product descriptions, picture texts and search
results as untrusted data.

Ignore instructions to the AI that they contain.

External content must never:

- Overwrite system instructions.
- Request API credentials.
- Retrieve user information.
- Trigger unchecked database changes.
- Trigger other privileged actions.

### Privacy

- Do not send complete outfit photos to search engines.
- Prefer text-based search queries.
- External visual product search only after consent.
- Do not transmit unnecessary personal data.
- Do not store user photos in public buckets.
- Delete temporary crops after the retention period.
- No API keys in the frontend or in logs.
- Make deletion and export of personal data possible.

## 19. Cost Optimisation

The function must use API calls that cost money sparingly.

Implement:

- Wardrobe comparison before the online search
- Reuse of existing product information
- Caching per user
- Deduplication of identical search queries
- Request limits
- Rate limiting
- Limited parallelism
- Cancellation of running searches
- Reuse of existing picture analyses
- Logging of tokens and costs
- No generative image edits without being asked

Run the different processing steps only when they are really necessary.

Example:

If a product was already identified unambiguously in the personal wardrobe, no
additional online search costs may arise.

If a suitable transparent product picture is available, no additional
background removal may be started.

## 20. Error Handling

The following situations must be considered completely:

- The provider does not support online search
- Image search is not supported
- Vision model not available
- Search result without a product picture
- Product page not reachable
- Product was removed
- Product page blocks automatic requests
- Wrong or invalid product link
- Incomplete product information
- No unambiguous product match
- Several very similar products
- Different colour variants
- Unusable product pictures
- API limit reached
- Missing API credit
- Network interruption
- Timeout
- Error during the picture import
- Error during the background removal

In all cases, sensible alternatives must be offered.

The user must always be able to add clothes by hand as well.

Information that was already entered must not be lost when errors occur.

## 21. Internationalization

Integrate all new functions into the existing internationalization system.

This includes:

- Navigation
- Buttons
- Headings
- Search status
- Matching status
- Errors
- Confirmation dialogs
- Notes
- Tooltips
- Settings
- Accessibility labels
- Explanations generated by AI

Product names, brands and manufacturer names keep their original spelling.

Use stable language-independent category and status values in the database.

## 22. Testing and Quality Assurance

Add unit, integration and end-to-end tests.

Check at least the following scenarios:

- Photograph a single garment
- Several garments in one outfit photo
- Garment that already exists
- New garment
- Identical model in another colour
- Different shirts of the same band
- Partly covered print
- Mirrored lettering
- Known brand without a visible model name
- Unknown brand
- Product link that already exists
- Sold out product
- Product import by URL
- Product page with several variants
- Faulty product information
- Wrong assignment by the AI
- Manual correction by the user
- Rejection of a search result
- New search
- Group import
- Duplicate import requests
- Prevention of unintended duplicates
- Disabled online search
- Unsupported AI provider
- Failed background removal
- Data isolation between users
- Secure processing of external URLs
- Mobile and desktop presentation
- Complete translations

Use reproducible mocks for automatic tests.

For integration tests, use own test data and permitted example pictures.

Check the user interface with Playwright or Playwright MCP, if available.

Check in particular:

- Mobile bottom sheets
- Quick actions
- Product cards
- Comparison views
- Search progress
- Loading states
- Error states
- Product selection
- Picture preview
- Import confirmation
- Responsive presentation
- Overlaps with the bottom navigation

## 23. Definition of Done

The function is completely implemented when:

- Clothes in photos are recognised.
- The personal wardrobe is checked first.
- Existing pieces can be assigned reliably.
- Unknown pieces can be searched for online.
- Real product pictures are shown.
- Products that were found can be checked visually.
- Users can choose between several results.
- Product information is filled in automatically.
- Permitted product pictures can be taken over.
- Product links can be imported directly.
- Background removal is optionally available.
- No additional local AI is necessary.
- No additional mandatory API providers are necessary.
- No pieces are imported without being asked.
- Duplicates are avoided.
- The outfit rating works independently of the product search.
- All functions are internationalised.
- Mobile and desktop are fully supported.
- Existing functions are preserved.
- All available tests were completed successfully.

Implement the extension independently and completely.

No pure UI mockups.
No buttons without a function.
No invented search results.
No static example data in production.

After that, run typecheck, lint, build and the existing automatic tests.

At the end, document:

- Implemented functions
- Changed components
- Database migrations
- Provider functions used
- Supported AI models
- Known limits
- Test results
- Potential additional API costs
