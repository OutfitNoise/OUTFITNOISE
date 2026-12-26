# OUTFITNOISE logo

## Task for development

Integrate the OUTFITNOISE symbol and wordmark consistently into the existing application. Before you change the brand presence, read this file and the existing `docs/design/design-system.md`. The variants defined below apply to the logo. The design system applies to layout, navigation and interface typography.

## 1. One symbol, three presentations

Use `./OUTFITNOISE.svg` in the project root as the only logo file. It contains the clothes hanger with the sound wave. Include it through the asset processing of the project. The path in the project root is not a public browser URL.

Extend the existing logo component or create one central `BrandLogo` component. In it, combine the symbol with the text `OUTFITNOISE`. The arrangements need no other SVG files. Keep routing, authentication and navigation.

| Variant | Structure | Use |
| --- | --- | --- |
| `horizontal` | Symbol on the left, wordmark on the right | Header and expanded sidebar |
| `stacked` | Symbol on top, wordmark below | Sign-in, registration and splash screen |
| `mark` | Only the symbol | Compact navigation, collapsed sidebar and app icons |

## 2. Symbol and wordmark

The symbol shows a clothes hanger whose lower bar turns into a sound wave. The logo and the brand name **OUTFITNOISE** stay the same in all languages.

Render the wordmark as text that does not break, in **Exo 2 Black Italic** with weight 900 and `letter-spacing: -0.016em`. Use the existing font management. If this cut is missing, include it locally. Use the real italic cut and avoid artificial slanting.

### Horizontal combination

The visible cap height of the wordmark is the reference size H.

| Element | Target size | Example for H = 24 px |
| --- | --- | --- |
| Height of the visible symbol | 1.35 × H | 32.4 px |
| Distance between symbol and wordmark | 0.35 × H | 8.4 px |
| Alignment | Optically centred vertically | Symbol on the left |

### Stacked combination

The visible width of the wordmark is the reference size W.

| Element | Target size | Example for W = 300 px |
| --- | --- | --- |
| Width of the visible symbol | 0.70 × W | 210 px |
| Distance between symbol and wordmark | 0.05 × W | 15 px |
| Alignment | Common centre axis | Symbol on top |

Implement the proportions in the layout of the component. Check the visible edges after the font has loaded. Consider the transparent margin of the symbol and the empty space of the text line.

## 3. Colours and backgrounds

| Token | Value | Use |
| --- | --- | --- |
| `--brand-primary` | `#FF3B30` | Signal Red for the symbol |
| `--brand-foreground` | `#F2F0EB` | Bone White for the wordmark |
| `--brand-background` | `#0B0B0B` | Noise Black for dark surfaces |

- **Standard on a dark ground** – Signal Red and Bone White. The background of the component stays transparent.
- **On a light or signal red ground** – both parts in Noise Black.
- **One colour on a dark ground** – both parts in Bone White.
- **In a theme** – the symbol takes `--brand-mark`, the wordmark `--brand-word`. A theme may set only these two colours. Shape, proportions, Exo 2 Black Italic and letter spacing stay the same in all themes. Both colours need 3:1 against the background.
- **On photos** – place the logo on a calm, plain surface with enough contrast.

Use the symbol inline with `currentColor` or as a CSS mask with `background-color: currentColor`. Keep the original path and the `viewBox`. With an external `<img>`, the CSS text colour does not reach the SVG path.

Avoid filters, gradients, outlines, shadows, distortion, rotation and glitch effects on the logo. Do not mirror the logo.

## 4. Sizes and placement

The following widths are guide values in CSS pixels for the complete logo. Choose the variant by the space that is really available.

| Place | Variant | Target width |
| --- | --- | --- |
| Mobile header | Horizontal | 150–175 px |
| Very narrow header | Symbol | 36–40 px |
| Desktop sidebar | Horizontal | 190–210 px |
| Collapsed sidebar | Symbol | 36–40 px |
| Desktop header | Horizontal | 220–260 px |
| Sign-in and registration | Stacked | 240–320 px |
| Splash screen | Stacked | 260–360 px |

- In the mobile header, first reserve space for the visible controls. If less than 150 px remain for the horizontal logo, use the symbol. Keep the click area at least 44 × 44 px.
- As a guide value, keep at least 8 px distance to neighbouring elements, and on generous surfaces at least half the cap height. Use the larger value.
- On subpages with a back button and page title, the logo can be omitted. The middle action of the bottom navigation keeps its plus symbol.
- For favicons and app icons, centre the symbol proportionally on a square surface. Check at 16 and 32 px that hook and wave stay recognisable. For maskable icons, respect the safe inner area.
- Fix only one dimension of the symbol. The second follows the intrinsic aspect ratio. Reserve the space before it loads.

## 5. Implementation

Use one central component, for example `BrandLogo`. Adapt the API to the existing conventions of the project. Separate the presentation from the link target, so that sign-in and splash screen can also have a static variant.

~~~tsx
type BrandLogoProps = {
  variant: 'horizontal' | 'stacked' | 'mark'
  tone?: 'brand' | 'light' | 'dark'
  decorative?: boolean
  className?: string
}
~~~

`brand` uses the original colours, or Signal Red for the single symbol. `light` and `dark` colour the complete logo in one colour. Use the existing design tokens if they have the same colour values.

Set the font on the common container, so that `cap` refers to the cap height of Exo 2. For the stacked variant, use a container with the width of the wordmark. The following values are a starting point for the optical fine adjustment.

~~~css
.brand-logo {
  display: inline-flex;
  align-items: center;
  inline-size: max-content;
  font-family: var(--font-exo-2, "Exo 2"), sans-serif;
  font-weight: 900;
  font-style: italic;
  line-height: 1;
  white-space: nowrap;
  color: var(--brand-foreground, #F2F0EB);
}
.brand-logo__word { letter-spacing: -0.016em; }
.brand-logo__mark {
  display: block;
  flex: none;
  color: var(--brand-primary, #FF3B30);
}
.brand-logo--horizontal { gap: 0.35cap; }
.brand-logo--horizontal .brand-logo__mark { height: 1.35cap; width: auto; }
.brand-logo--stacked { flex-direction: column; }
.brand-logo--stacked .brand-logo__mark { width: 70%; height: auto; margin-bottom: 5%; }
.brand-logo--mark .brand-logo__mark { width: 40px; height: auto; }
.brand-logo--light { color: var(--brand-foreground, #F2F0EB); }
.brand-logo--dark { color: var(--brand-background, #0B0B0B); }
.brand-logo:is(.brand-logo--light, .brand-logo--dark) .brand-logo__mark {
  color: inherit;
}
~~~

The example assumes an inline SVG. When you include it, remove fixed width and height attributes from the rendered SVG component, so that the symbol does not widen the stacked arrangement. Control the total size of the combination with the font size on the container. For `mark`, render only the symbol.

In the header, a container query can switch between symbol and horizontal logo by the remaining width. Make sure that only one variant is visible and accessible for assistive technology at any time.

## 6. Accessibility

- **Logo as a link** – give the link an accessible name that describes brand and target. Then hide the contained logo component from screen readers with `aria-hidden="true"`.
- **Standalone logo** – let the visible wordmark be read out and set `aria-hidden="true"` on its SVG. For the symbol alone, use `role="img"` and `aria-label="OUTFITNOISE"`.
- **Decorative repetition** – hide it from screen readers. Avoid double announcements and additional tab stops.
- **Keyboard** – the link needs a clearly visible focus ring. Make sure that no parent container cuts it off.

## 7. Check and completion

Check the real places with the existing browser and Playwright tests. Add targeted tests if necessary.

- [ ] Check the header at 320, 390 and 430 px and the sidebar at 1024 and 1440 px.
- [ ] Check expanded and collapsed navigation, sign-in and splash screen, if they exist.
- [ ] At 200 % zoom, the logo covers neither page title nor actions.
- [ ] The link can be reached with the keyboard and has exactly one suitable accessible name.
- [ ] Symbol and Exo 2 Black Italic load without errors. Wordmark and wave stay completely visible and undistorted.
- [ ] Compare colours and proportions visually with the tables.
- [ ] Run the existing lint, type and build checks. Briefly document changes, checked views and open points.

## Rule in AGENTS.md

> Before you change the logo, header, sidebar, authentication pages or app icons, read the file `docs/design/logo.md`. Use the logo component described there and check the necessary space, contrast and accessible link names.
