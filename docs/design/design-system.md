# OUTFITNOISE – UI/UX & Design System Guidelines

## 0. Scope: shared rules and the NOISE theme

OUTFITNOISE has six themes, see [themes.md](themes.md). This file has two parts.

- **For every theme:** layout, spacing, breakpoints, navigation structure, order of content, behaviour of components, states, touch targets, accessibility and language rules.
- **Only inside NOISE:** the design direction in section 2, the colour values in section 3, the font families and capitals in section 4, corners without radius and the ban on shadows. NOISE keeps this look, dark as the original and light as a counterpart.

Where a rule names a colour, a font or a corner, build it with the semantic token. The theme gives the value. A rule such as "red" means the primary colour of the active theme.

## 1. Task

Revise and extend the existing frontend of OUTFITNOISE with the following
binding design system.

OUTFITNOISE is an intelligent digital wardrobe with AI-supported outfit
advice, clothing management, outfit planning and personal style development.

Before you implement anything, analyse the existing project structure,
components, pages, functions and design tokens.

Integrate the design system into the existing application.

- Keep all existing functionality.
- Keep existing APIs, database structures and business logic.
- Prefer to develop existing components further.
- Do not install unnecessary dependencies.
- Do not replace existing features with static mockups.
- Do not rebuild the application from scratch.
- Do not simulate missing functions with buttons that do nothing.
- Roll out all changes consistently across the whole application.

The following rules define the visual identity and the interaction design of
the application.

---

## 2. Design Direction

Design style: Dark Editorial Neo-Brutalism

Combine these styles:

- Swiss International Typographic Style
- Underground Streetwear
- Neo-Brutalism
- Industrial Minimalism
- Alternative Fashion
- Editorial Fashion Design
- Punk and metalcore aesthetics

Visual weighting:

- 80 % functional minimalism
- 15 % editorial fashion
- 5 % controlled visual disturbance

The application should feel high-quality, rebellious, self-confident,
authentic and modern.

It should look like a fashion product of its own.

Garments and outfits are always the centre of attention.

Visual inspiration:

- Nothing
- Carhartt WIP
- SSENSE
- Represent
- Spotify
- Underground Fashion Magazines
- Streetwear Lookbooks
- Concert posters and clothing labels

Do not copy existing designs directly.

---

## 3. Design Tokens

Define all recurring design values centrally as CSS custom properties and
integrate them into the existing Tailwind and component system.

### Colours

--background: #0B0B0B;
--background-secondary: #111111;
--surface: #141414;
--surface-raised: #1C1C1C;
--surface-hover: #242424;
--surface-active: #2A2A2A;

--border-subtle: #252525;
--border-default: #303030;
--border-strong: #565656;
--border-interactive: #808080;

--foreground: #F2F0EB;
--foreground-secondary: #B5B5B5;
--foreground-muted: #969696;
--foreground-disabled: #666666;

--primary: #FF3B30;
--primary-hover: #FF5147;
--primary-active: #E63328;
--primary-foreground: #0B0B0B;

--success: #83C995;
--warning: #E8B85C;
--error: #FF6B61;
--info: #8EB8E5;

--focus-ring: #F2F0EB;

### Colour distribution

- 75 % black and anthracite
- 20 % off-white and grey tones
- 5 % signal red

Use signal red only on purpose.

Suitable places:

- Primary actions
- Active navigation
- Selected elements
- Important status information
- Progress indicators
- Small graphic accents

No large red backgrounds for normal content areas.

No gradients.

No neon or glow effects.

Use semantic tokens instead of hardcoded colour values in single components.

---

## 4. Typography

Use the following fonts if they are technically compatible with the existing
project.

### Anton

Use:

- Hero headlines
- Page titles
- Large statements
- Editorial headlines
- Highlighted numbers

Properties:

- Uppercase
- Tight letter spacing
- Compact line height
- Dominant visual hierarchy

### Barlow Condensed

Use:

- Navigation
- Buttons
- Categories
- Section headlines
- Tabs
- Filters

Weights:

- 600
- 700
- 800

### Inter

Use:

- Body text
- Forms
- Descriptions
- Dialogs
- Settings
- Chat messages

Weights:

- 400
- 500
- 600

### JetBrains Mono

Use:

- Metadata
- Sizes
- Materials
- Statistics
- Date and time
- Technical labels
- Numbering

Weights:

- 400
- 500

Deliver fonts locally from `public/fonts`, see docs/design/themes.md.

### Responsive typography

| Element         | Mobile  | Tablet | Desktop |
|-----------------|---------|--------|---------|
| Display         | 56px    | 80px   | 112px   |
| Hero            | 44px    | 64px   | 88px    |
| H1              | 36px    | 48px   | 64px    |
| H2              | 28px    | 32px   | 40px    |
| H3              | 22px    | 24px   | 28px    |
| Body            | 16px    | 16px   | 16px    |
| Body Small      | 14px    | 14px   | 14px    |
| Button          | 18px    | 18px   | 18px    |
| Navigation      | 16px    | 18px   | 18px    |
| Metadata        | 12px    | 12px   | 13px    |
| Bottom Nav      | 12px    | 12px   | -       |

Use clamp() for fluid typography.

Headlines must never run out of the viewport uncontrolled.

**Today**, **Tomorrow**, **Week** and **Later** share one line as four titles. On a phone
they use the smaller size `text-days`, so that the line holds in every theme and language.
With larger text they grow and wrap between the words.

Consider long German terms and dynamic content.

Use uppercase through CSS text-transform.

Body text keeps normal upper and lower case.

---

## 5. Layout & Spacing

Mobile first is mandatory.

On smartphones, the application should feel like a high-quality native app.

### Breakpoints

- Mobile Small: 320px
- Mobile: 375px
- Mobile Large: 430px
- Tablet: 768px
- Desktop: 1024px
- Desktop Large: 1280px
- Wide: 1536px

### Grid

- Mobile: 4 columns
- Tablet: 8 columns
- Desktop: 12 columns

### Spacing

Use a 4px base grid and prefer 8px steps.

- 4px
- 8px
- 12px
- 16px
- 24px
- 32px
- 40px
- 48px
- 64px
- 80px
- 96px

### Page margins

- Mobile: 16px
- Tablet: 24px
- Desktop: 32–48px
- Maximum content width: 1600px

### Basic rules

- Border radius is 0px as a rule.
- No rounded cards.
- No pill buttons.
- No unnecessarily nested containers.
- Structure surfaces with distance and lines.
- Content may be asymmetric on purpose.
- Interactive elements stay in predictable positions.
- No horizontal scrollbars at page level.
- No unnecessary empty areas.
- Do not use a card for every piece of content.

---

## 6. Mobile App Shell

The mobile application consists of:

1. Compact header
2. Scrollable main content
3. Fixed bottom navigation
4. Central quick action button
5. Context-dependent bottom sheets

Use 100dvh and consider mobile browser bars, virtual keyboards and safe areas.

### Mobile header

Height: 56–64px

Start page:

Left:
- OUTFITNOISE logo or wordmark

Right:
- Search
- Notifications, if they exist
- Optional profile picture

Subpages:

Left:
- Back button

Middle, or next to it on the left:
- Page title

Right:
- Context-dependent actions
- Overflow menu

Properties:

- Background #0B0B0B
- Thin lower divider
- Sticky position
- No transparency
- No backdrop blur
- No oversized header

On very small displays, move less important actions into the overflow menu.

---

## 7. Mobile Bottom Navigation

Implement a permanently reachable bottom navigation for smartphones and
compact tablets below 1024px.

The bottom navigation is the primary mobile navigation concept.

### Structure

| Position | Function     | Lucide icon    | Label (English) | Label (German) |
|----------|--------------|----------------|-----------------|----------------|
| 1        | Dashboard    | House          | Today           | Heute          |
| 2        | Wardrobe     | Shirt          | Closet          | Closet         |
| 3        | Quick action | Plus           | Add             | Neu            |
| 4        | Outfits      | Layers3        | Outfits         | Outfits        |
| 5        | AI stylist   | AudioLines     | Noise AI        | Noise AI       |

Use existing routes and real functions of the project.

Make profile, settings and secondary functions reachable through the header or
an existing profile menu.

If the application has another information architecture, integrate the
navigation accordingly.

### Visual design

- Position fixed bottom
- Full viewport width
- Base height 68–76px
- Additional safe area through env(safe-area-inset-bottom)
- Background #111111
- Border-top 1px solid #303030
- Five evenly distributed areas
- No rounded outer edges
- No floating pill container
- No glassmorphism effects
- Icons 22–24px
- Icon stroke 1.75–2px
- Labels in Barlow Condensed SemiBold
- Labels visible, also for inactive elements
- Minimum touch area 48x48px

### Inactive state

- Icon and label in #969696
- Transparent background

### Active state

- Icon and label in signal red
- Additional 2px red indicator at the upper edge
- aria-current="page"
- No exaggerated animations

### Behaviour

- The navigation stays visible during normal scrolling.
- Keep existing scroll positions for each main area.
- Another tap on the active tab scrolls to the top.
- Browser back works as expected.
- No unnecessary full reloads when switching tabs.
- The bottom navigation must never cover content.
- Hide it in open fullscreen editors or camera views.
- Avoid overlaps when the on-screen keyboard is open.
- Do not allow interaction with the navigation in modal dialogs.

The main content gets enough lower distance for navigation, quick action and
safe area.

---

## 8. Central Quick Action

The middle position of the bottom navigation is a highlighted quick action.

It does not navigate to a page of its own but opens a quick action menu.

### Design

- Size 52x52px to 56x56px
- Square
- Border radius 0px
- Background signal red
- Black plus icon
- Icon size 28–32px
- Slightly above the navigation
- Optional 3px hard black shadow
- No circle
- No glow
- No gradient

The button should be a recognisable brand element.

### Interaction

When it opens:

- The plus icon rotates by 45 degrees.
- The quick action menu opens from below.
- The background becomes darker.
- Animation at most 200ms.

When it closes:

- The icon returns to its initial position.
- The focus returns to the button that opened it.

### Quick action menu

Title: CREATE

Optional small label: QUICK ACTIONS

Offer the following actions, depending on the functions that really exist.

1. Photograph a garment
   Icon: Camera
   Description: Add it directly with the camera

2. Add from the gallery
   Icon: Images
   Description: Upload one or more pictures

3. Add a garment by hand
   Icon: Shirt
   Description: Enter the details yourself

4. Create an outfit
   Icon: Layers3
   Description: Combine garments

5. Generate an AI outfit
   Icon: AudioLines
   Description: Noise AI combines your wardrobe

6. Plan an outfit
   Icon: CalendarPlus
   Description: Reserve a look for a day

7. Random outfit
   Icon: Shuffle
   Description: Let it surprise you

Give priority to the four most important actions.

Other existing actions can follow below.

### Presentation

- Camera and gallery as two dominant square action areas next to each other.
- Other actions as a compact vertical list.
- Icons aligned to the left.
- Title in Barlow Condensed Bold.
- Description in Inter.
- Thin horizontal dividers.
- No isolated, rounded tiles.
- Close button that is easy to reach.

### Bottom sheet

- Full screen width on smartphones
- Maximum height 85dvh
- Own scroll area
- Background #141414
- Border-top 1px solid #565656
- No rounded upper corners
- Subtle horizontal drag indicator
- Consideration of the safe area
- Closes through swipe down, Escape, close button or overlay
- Lock background scrolling
- Keep the focus inside the dialog
- Swipe gestures must not hinder regular scrolling
- Native back navigation should close the sheet first

---

## 9. Desktop Navigation

From 1024px, use a vertical sidebar.

### Sidebar

- Width 240–260px
- Optionally collapsible to 72px
- Fixed position
- Background #111111
- Right border 1px solid #303030
- Logo in the upper area
- No floating navigation elements

### Structure

OUTFITNOISE logo

MAIN
- Dashboard
- Closet
- Outfits
- Noise AI
- Planner

LIBRARY
- Favorites
- Collections
- History

INSIGHTS
- Statistics
- Style Profile

SYSTEM
- Settings
- Profile

Show only functions that really exist.

### Desktop quick action

Prominent red button:

+ CREATE

Position below the logo or above the main navigation.

Opens a centred quick action dialog or a contextual menu with the same actions
as on mobile.

### Sidebar footer

- Profile picture
- User name
- Settings
- Optional existing account information

### Active navigation item

- Red vertical indicator
- Light text
- Subtle dark background
- No rounded highlight area

---

## 10. Dashboard / Home

The dashboard should look like a personalised fashion magazine.

Avoid a typical SaaS view with many KPI cards.

### Mobile order

1. Personal greeting
2. Weather and context of the day, if available
3. Outfit of the Day
4. Context-dependent quick actions
5. Recently added garments
6. Recently worn outfits
7. Recommendations and insights

### Outfit of the Day

The recommended outfit is the main visual element.

- Large presentation of the garments
- Cut-out product pictures
- Deliberately arranged outfit collage
- Editorial layout
- Minimal background
- Small technical metadata
- Weather information
- Optional occasion and style

Possible actions:

- Wear today
- Combine again
- Save
- Edit outfit
- Show alternatives

One visually dominant primary action.

Secondary actions as subtle icon buttons or text actions.

### Dashboard quick actions

Compact, at most four contextual actions:

- Shuffle
- Scan
- Create
- Ask AI

The actions should point to existing functions.

Avoid redundant quick actions if the function is already directly reachable in
the visible area.

### Horizontal content areas

For recently used content:

- Horizontal scrolling
- CSS scroll snap
- Partly visible next elements as a scroll hint
- Visible heading
- Show all
- No automatic carousels

---

## 11. Digital Closet

The closet is one of the most important views.

The presentation follows high-quality fashion online shops and digital product
archives.

### Header

- Large heading CLOSET
- Number of garments in monospace
- Search
- Filter
- Sorting
- Change view

### Categories

Horizontally scrollable categories on mobile.

For example:

- All
- Tops
- Bottoms
- Outerwear
- Shoes
- Accessories

Use categories from the existing data.

Mark the active category with a red underline.

### Product grid

- Mobile: 2 columns
- Tablet: 3–4 columns
- Desktop: 4–6 columns
- Gap mobile: 8–12px
- Gap desktop: 16–24px

Optional compact grid view with more columns.

### Clothing card

- Aspect ratio 4:5 or 1:1
- Uniform picture areas
- Object completely visible through object-fit: contain
- Cut-out garments
- Neutral contrasting background
- No unnecessary shadows
- No rounded corners
- Favourite action at the top right
- Optional status at the bottom left
- Brand name
- Garment name
- Size and colour as metadata

Black garments must stand out clearly from the background.

If necessary, use light product surfaces in Bone White or neutral grey.

The product pictures get more visual weight than the UI.

### Interactions

- Tap opens details.
- The favourite button reacts directly.
- Long press optionally activates multiple selection.
- Multiple selection must also be reachable without a long press.
- Hover on desktop with a subtle picture enlargement.
- No functions that are only reachable by hover.

### Filter

Mobile:
- Bottom sheet with categories, colours, brands and other filters that really
  exist.

Desktop:
- Inline filters, popover or filter sidebar.

Show active filters visibly.

Keep filter states when detail pages are opened and closed.

Functions:

- Reset all
- Show results
- Remove single filters

---

## 12. Clothing Detail

Mobile detail views get a structure that puts the picture first.

Order:

1. Large garment picture
2. Picture gallery, if available
3. Brand and name
4. Category and colour
5. Primary actions
6. Attributes
7. Garments that go with it
8. Related outfits
9. Wearing history and statistics

Show attributes in the style of a clothing label.

Example:

BRAND       CARHARTT WIP
SIZE        XL
COLOR       WASHED BLACK
FIT         RELAXED
MATERIAL    COTTON

Technical labels in JetBrains Mono.

Important actions:

- Add to outfit
- Edit
- Mark as favourite
- Mark as worn

Destructive actions only through a separate menu and with suitable
confirmation.

---

## 13. Outfit Builder

The outfit builder should feel like a creative workspace.

### Desktop

- Left sidebar with garments
- Central outfit canvas
- Right sidebar with settings and details
- Drag and drop, if available
- Alternative operation through selection and buttons

### Mobile

- Outfit canvas in the upper area
- Garment library as an expandable bottom sheet
- Horizontal categories
- Fast change between garments
- Save action that is easy to reach
- No competing fixed navigation elements

### Canvas

- Neutral background
- Optional subtle grid
- Garments with enough free space
- Clear selection marking
- No overloaded toolbars

Support existing functions such as:

- Exchange
- Remove
- Move
- Scale
- Undo
- Redo
- AI alternatives
- Save

Warn before leaving by accident with unsaved changes.

---

## 14. Noise AI

The AI assistant gets a visual identity of its own within the design system.

No typical AI interface with purple gradients, stars or generic robot avatars.

### Branding

- Name: NOISE AI
- Icon: AudioLines or a simplified sound wave from the logo
- Accent colour: signal red
- Technical status displays in JetBrains Mono

### Entry

Large headline, for example:

WHAT'S THE
VIBE TODAY?

Below it, contextual suggestions:

- What should I wear today?
- Rate my outfit.
- Combine my black cargo trousers.
- What suits the current weather?
- What is missing in my wardrobe?

Personalise the suggestions according to the available data and functions.

### Chat

- Calm, readable conversation
- No oversized chat bubbles
- Clear separation between user and AI
- User texts in slightly separated areas
- AI answers with generous text layout
- Visual outfit cards directly inside the answers
- Interactive garments
- Possibility to save suggested outfits

### Input area

- Sticky at the lower edge of the screen
- Text field that grows automatically
- Add a picture, if available
- Camera, if available
- Red send button
- Consideration of the virtual keyboard
- Enough distance to the bottom navigation

### Loading state

Use a subtle animated sound wave.

No artificial waiting times or pretended analysis phases.

---

## 15. Upload & Camera

The upload should work as smoothly as possible.

### Mobile flow

1. Choose camera or gallery.
2. Show a picture preview.
3. Start the existing picture recognition.
4. Show the recognised information.
5. Allow corrections.
6. Save the garment.
7. Optionally add the next garment directly.

### UX rules

- Large touch areas.
- Camera access only after a deliberate user action.
- Offer an alternative choice if permission is denied.
- Show the upload progress visibly.
- Allow cancelling and trying again.
- Show multiple uploads clearly.
- Handle errors per picture.
- Make recognised AI data correctable before saving.
- Keep data that was already entered when errors occur.

Do not send camera or picture data to additional external services.

---

## 16. Components

Create or extend reusable components.

### Buttons

Primary:
- Signal red background
- Noise black text
- Barlow Condensed Bold
- Uppercase
- 48px minimum height
- 0px radius
- Optional Lucide icon

Secondary:
- Transparent background
- Visible border
- Bone white text

Ghost:
- No border
- Subtle hover background

Destructive:
- Unambiguous label
- Separate presentation
- Error colour

Icon button:
- 44–48px touch area
- Icon 20–24px
- Accessible label

### Inputs

- Minimum height 48px
- Background #141414
- 1px border with enough contrast
- 0px radius
- Text size at least 16px on mobile
- Visible label
- Unambiguous focus state
- Error message below the field
- No placeholder as the only label

### Choices

- One answer: chips with a round sign (`Choice`). Several answers: chips with a square check mark (`PickSign many`)
- The sign is always visible, also before the first tap. Colour is never the only sign of a selection
- A question says "Choose one" or "Several possible", what it is for, and gives an example
- Long lists use a normal select field (`Select`). An entry for own words opens a text field (`SelectOrOwn`). No search-as-you-type lists, because phones do not show them reliably

### Native controls

- Lists, switches, sliders and the sign of a closed part are real browser controls, so that keyboard, screen reader and phone work as people know them. Their look comes from `app/globals.css`, once for all themes
- An open list looks like the menu: `--popover`, `--border-strong`, `--radius-popover`, `--shadow-dialog`, rows of at least 44 px. A check mark shows the chosen row, colour alone never does
- Chrome, Edge and Safari from version 27 on show this list (`appearance: base-select`). Firefox draws its own list in the colours of the theme
- Use `Select` from `components/ui.tsx` and no plain `select`. Only there, Escape closes the list and not the sheet around it, and a long list scrolls inside a sheet
- Use `Toggle` and no plain checkbox
- With high contrast, all of them keep the look of the system
- The calendar of a date field and the colour picker belong to the system and cannot be styled

### Badges

- Rectangular
- Small monospace font
- Compact
- Clear status marking
- No pill shape

### Tabs

- Text-based
- Active underline in signal red
- No rounded containers
- Horizontally scrollable on mobile

### Dialogs

Mobile:
- Bottom sheets for compact interactions
- Fullscreen views for complex forms

Desktop:
- Centred dialogs or side panels
- Clear title
- Unambiguous actions
- Visible close button

### Toasts

- Rectangular
- Coloured status indicator
- Clear short texts
- Optional undo action
- On mobile above the bottom navigation
- On desktop at the bottom right
- Do not show critical information only as a toast

### Language switcher

- One component, `LanguageSwitcher`, on sign-in, setup, invitation, password
  pages and onboarding. In the settings, the same list is part of "Language and
  formats". In the setup, the same list is the first step
- Lucide icon Languages, no flags
- Every language in its own name: English, Deutsch
- Mobile: bottom sheet. Desktop: dropdown
- The current language is marked visibly and for screen readers
- A change never signs out, changes the page or discards entries

---

## 17. Icons

Use a consistent icon system with Lucide React, if it already exists or is
compatible with the project.

Standard sizes:

- Small: 16px
- Default: 20px
- Navigation: 24px
- Large: 28px
- Feature: 32px

Stroke width: 1.75–2

Suitable icons:

- House
- Shirt
- Layers3
- AudioLines
- Camera
- Images
- Shuffle
- Heart
- Search
- SlidersHorizontal
- CalendarDays
- Plus
- Ellipsis
- Settings
- UserRound
- ScanLine
- History
- ChartNoAxesCombined
- Bookmark
- RotateCcw
- Languages

No emojis as functional UI icons.

Use the existing OUTFITNOISE SVG as the brand symbol.

Integrate the logo with currentColor if it is rendered inline.

---

## 18. Motion & Microinteractions

Keep animations short, direct and functional.

### Timing

- Button feedback: 80–120ms
- Hover: 120–150ms
- Dropdown: 150ms
- Bottom sheet: 180–220ms
- Dialog: 180–220ms
- Page change: at most 200ms

### Easing

cubic-bezier(0.22, 1, 0.36, 1)

### Allowed animations

- Subtle translation
- Opacity
- Scale between 0.98 and 1.03
- Rotating plus icon
- Animated sound wave
- Small status transitions
- Active navigation indicators

### Avoid

- Exaggerated spring animations
- Permanently moving backgrounds
- Parallax effects
- Long page transitions
- Permanent glitches
- Flashing elements
- Animations that delay user actions

Respect prefers-reduced-motion completely.

---

## 19. Brand Details

Use recurring graphic elements sparingly.

- Sound waves from the logo
- Barcode elements
- Technical numbering
- Editorial dividers
- Clothing labels
- Small diagonal markings
- Subtle noise textures
- Sticker-like labels
- Oversized typographic numbers

Examples:

01 / 06
ITEM_024
DAILY ROTATION
IN YOUR CLOSET
RECENTLY WORN
STYLE PROFILE
ON REPEAT

Decorative elements must impair neither readability nor usability.

No random technical texts without a connection to the content.

Use grain textures only on selected decorative surfaces.

---

## 20. Language and Microcopy

The application should communicate in a self-confident, direct and human way.

English is the default and the canonical source. German is complete. How texts
are stored and checked: docs/development/internationalization.md.

Do not mix German and English without a rule.

Short English brand names and navigation terms are possible if they are used
consistently as a part of the product identity: OUTFITNOISE, Noise AI, Style
DNA, Closet, Wardrobe Check. They stay the same in every language.

Address people directly: "you" in English, the informal "du" in German.

Examples:

| English | German |
|---------|--------|
| Your look for today | Dein Look für heute |
| Combine again | Neu kombinieren |
| Wear today | Heute tragen |
| Save outfit | Outfit speichern |
| What goes with it? | Was passt dazu? |
| Show me alternatives | Zeig mir Alternativen |

No exaggerated youth slang.
No forced anglicisms in German.
No unnecessary emojis.
No generic AI marketing texts.

### Space for other languages

- Plan 30 to 40 % more length than the English text needs.
- Buttons, tabs and labels may wrap. Never cut off a text that a person needs.
- No fixed widths for texts and no text in pictures.
- Use logical CSS properties (start and end) where direction matters.
- Check each new view in both languages at 320 px and at 200 % font size.

---

## 21. Loading, Empty & Error States

Every data-dependent view needs defined states.

### Loading

- Skeletons that match the later layout
- Subtle animation
- No layout shifts
- Keep existing content during background updates

### Empty

- Short meaningful headline
- Small illustration or suitable icon
- Concrete next action
- No empty white areas

Example:

EMPTY CLOSET

Your first look starts with your first garment.

[ Add garment ]

### Error

- Understandable error message
- Try again
- Keep existing input
- No technical stack traces in the frontend

### Offline

- Communicate connection problems unambiguously
- Continue to show data that is already available, if possible
- Allow a retry
- Do not pretend that something was saved

---

## 22. Accessibility

Follow WCAG 2.2 AA.

- Check for sufficient colour contrast.
- At least 4.5:1 for normal text.
- At least 3:1 for large text.
- Sufficient contrast for relevant UI borders and icons.
- Touch areas preferably at least 44x44px.
- Visible focus rings.
- Full keyboard operation.
- Semantic HTML.
- Meaningful ARIA attributes.
- Screen reader support, with labels in the language of the page.
- No status messages that only use colour.
- No actions that only work with gestures.
- No actions that only work with hover.
- Focus management in dialogs and bottom sheets.
- Respect reduced motion.
- Allow zoom and text enlargement.
- Meaningful alternative texts for garment pictures.
- Hide decorative elements from screen readers.

Adjust colour values if the planned combinations do not reach the necessary
contrast.

---

## 23. Responsive & Performance

- Develop mobile first.
- Respect the existing server and client component structure.
- No unnecessary client components.
- Deliver pictures responsively.
- Lazy loading for product pictures that are not visible.
- Reserve picture sizes and aspect ratios.
- No unnecessary re-renders.
- Render large libraries efficiently.
- Pagination or virtualisation if necessary.
- Prefer transform and opacity for animations.
- No external font requests at runtime.
- No additional tracking services.
- No unnecessary network requests.

With the existing PWA support, also consider:

- Standalone display mode
- App icons
- Theme colour
- Safe areas
- Status bar
- Navigation without browser chrome
- Existing offline functionality

Do not introduce new PWA infrastructure without a functional need.

---

## 24. Recommended Component Structure

Follow the existing project architecture.

Aim for the following logical division:

components/
  layout/
    app-shell
    mobile-header
    bottom-navigation
    desktop-sidebar
    page-header
    page-container

  navigation/
    quick-action-trigger
    quick-action-menu
    profile-menu

  ui/
    button
    icon-button
    input
    badge
    tabs
    bottom-sheet
    dialog
    toast
    skeleton
    empty-state
    error-state

  wardrobe/
    clothing-card
    clothing-grid
    clothing-detail
    clothing-filters
    category-navigation
    clothing-uploader

  outfits/
    outfit-card
    outfit-preview
    outfit-canvas
    outfit-actions
    outfit-builder

  ai/
    noise-chat
    noise-input
    noise-message
    noise-waveform
    outfit-recommendation

  brand/
    outfitnoise-logo
    noise-pattern
    editorial-label

Reuse existing components and do not build parallel component systems.

---

## 25. Forbidden Design Decisions

Avoid these patterns explicitly:

- Glassmorphism
- Neumorphism
- Colourful gradients
- Purple AI aesthetics
- Excessive glow effects
- Round floating action buttons
- Pill-shaped navigation
- Large border radii
- Excessive nesting of cards
- Generic SaaS dashboards
- Unnecessary KPI tiles
- Random illustrations
- Emojis as navigation
- Overloaded grunge textures
- Permanent glitch effects
- Exaggerated animations
- UI elements without a function
- Fake data in production views
- Desktop layouts that are only made smaller for mobile
- Horizontal overflow of the application
- Unnecessary confirmation dialogs
- Several competing primary actions

---

## 26. Order of Implementation

Work step by step and check each phase for regressions.

Phase 1 – Inventory
- Analyse the project structure.
- Record existing components.
- Identify routes and functions.
- Check existing design decisions.

Phase 2 – Foundation
- Design tokens
- Colours
- Typography
- Spacing
- Global styles
- Basic components

Phase 3 – App Shell
- Mobile header
- Bottom navigation
- Quick actions
- Desktop sidebar
- Responsive page structure

Phase 4 – Core Features
- Dashboard
- Closet
- Clothing details
- Upload
- Outfits
- Outfit builder
- Noise AI

Phase 5 – Secondary Features
- Profile
- Settings
- Statistics
- Calendar
- Other existing pages

Phase 6 – Polish
- Microinteractions
- Loading states
- Empty states
- Error states
- Accessibility
- Performance

Phase 7 – Testing
- Function tests
- Responsive tests
- Visual check
- Regression tests

Do the implementation independently.

Do not wait for a confirmation after each phase.

---

## 27. Quality Assurance with Playwright

Use existing Playwright tests and the Playwright MCP, if available.

Check the real application in the browser.

### Viewports

- 320x568
- 375x812
- 390x844
- 412x915
- 430x932
- 768x1024
- 1024x768
- 1280x800
- 1440x900
- 1920x1080

### Scenarios

- Bottom navigation on all main pages
- Active navigation states
- Open and close the quick action menu
- Navigation across all existing routes
- Scroll positions
- Search
- Filter
- Sorting
- Add a garment
- Edit a garment
- Create an outfit
- Save an outfit
- AI chat
- Mobile input fields and keyboard behaviour
- Both languages, with long German texts
- Change of the language in the middle of a form
- Empty states
- Loading states
- Error states
- Dialogs and bottom sheets
- Multiple selection
- Keyboard navigation
- Focus management
- Browser back
- Horizontal overflow
- Overlapping or covered elements
- Very small displays
- Mobile landscape

For writing tests, use isolated test data and no production user data.

Take screenshots of the most important views on mobile and desktop.

Judge the screenshots visually and correct design errors independently.

Use existing test, lint, typecheck and build commands.

Do not remove or weaken tests to get around errors.

Document tests that cannot be run and remaining problems openly.

---

## 28. Definition of Done

The implementation is complete when:

- All existing functions still work.
- All pages use the common design system.
- Mobile operation is fully implemented.
- The bottom navigation works reliably.
- Quick actions are connected to real functions.
- Fixed elements cover no content.
- All relevant states are considered.
- No unintended horizontal scrollbars exist.
- The application works on small and large displays.
- Every view is complete in English and German.
- There are no new TypeScript or build errors.
- The available automatic tests pass.
- The most important views were checked visually.
- The result has a consistent brand presence.

At the end, write a short summary of the changes, the checked functions and
remaining limits.

---

## 29. Design Philosophy

OUTFITNOISE is a fashion app with a personality of its own.

Operation must stay intuitive, fast and simple.

The visual identity may be loud.
The user guidance must stay calm.

Every design decision should serve at least one of these goals:

- Better usability
- Clearer information hierarchy
- Stronger brand identity
- Better presentation of the clothes
- Faster access to important functions

OUTFITNOISE

YOUR CLOSET.
YOUR RULES.
