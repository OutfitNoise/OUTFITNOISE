/**
 * The token contract. Every theme must give a value for every name here, in its own theme.css or by inheriting from base.css.
 * ci/check-themes.mjs fails when one is missing, unknown, empty, of the wrong kind or part of a circle.
 */
export const TOKENS = {
  color: [
    "background", "background-secondary", "foreground", "foreground-secondary", "muted", "muted-foreground",
    "surface", "surface-raised", "surface-hover", "surface-active", "surface-disabled",
    "card", "card-foreground", "popover", "popover-foreground",
    "primary", "primary-foreground", "primary-hover", "primary-active", "secondary", "secondary-foreground", "accent", "accent-foreground",
    /* The chosen one of several: chips, switches, segments. */ "selected", "selected-foreground",
    "border", "border-subtle", "border-strong", /* Edge of a control, 3:1 against every surface. */ "input", "ring",
    "success", "success-foreground", "warning", "warning-foreground", "destructive", "destructive-foreground", "info", "info-foreground",
    "overlay", "skeleton", "selection", "selection-foreground",
    /* Behind every garment: light enough for black wool, dark enough for a white shirt, in both modes. */ "image-background", "image-foreground",
    "navigation-background", "navigation-foreground", "navigation-active", "navigation-active-foreground", "navigation-muted", "navigation-border", "navigation-marker",
    "sidebar-background", "sidebar-foreground", "sidebar-active", "sidebar-border",
    "quick-action-background", "quick-action-foreground",
    "brand-mark", "brand-word", "ornament-color",
    "chart-1", "chart-2", "chart-3", "chart-4", "chart-5",
  ],
  font: ["font-display", "font-heading", "font-body", "font-navigation", "font-button", "font-metadata"],
  number: [
    "display-weight", "heading-weight", "label-weight", "body-weight", "button-weight", "navigation-weight",
    "heading-line-height", "body-line-height", /* Wide letters need smaller headings than narrow ones. */ "display-scale", "heading-scale",
    "motion-hover-scale", "motion-press-scale", "icon-stroke",
  ],
  length: [
    "display-letter-spacing", "heading-letter-spacing", "button-letter-spacing", "metadata-letter-spacing", "label-size",
    "radius-card", "radius-button", "radius-input", "radius-dialog", "radius-badge", "radius-image", "radius-popover", "radius-tooltip", "radius-sheet", "radius-avatar", "quick-action-radius",
    "border-width", "divider-width", "focus-ring-width", "focus-ring-offset", "ornament-width", "ornament-height",
  ],
  transform: ["heading-transform", "button-transform", "navigation-transform", "metadata-transform"],
  shadow: ["shadow-sm", "shadow-md", "shadow-lg", "shadow-card", "shadow-button", "shadow-dialog", "shadow-navigation", "shadow-image", "quick-action-shadow"],
  time: ["motion-fast", "motion-normal", "motion-slow"],
  easing: ["motion-easing"],
  /** Decoration. "none" switches it off. */
  image: ["page-texture", "ornament-image"],
} as const;

export type TokenKind = keyof typeof TOKENS;
export const KIND_OF: ReadonlyMap<string, TokenKind> = new Map((Object.keys(TOKENS) as TokenKind[]).flatMap((kind) => TOKENS[kind].map((name) => [name, kind] as const)));

/** Text and its grounds, WCAG 2.2 AA: 4.5:1. The names left of the arrow are read on every name right of it. */
export const TEXT_ON: readonly (readonly [text: readonly string[], grounds: readonly string[]])[] = [
  [["foreground", "foreground-secondary", "muted-foreground"], ["background", "background-secondary", "surface", "surface-raised", "surface-hover", "muted"]],
  [["foreground"], ["surface-active"]],
  [["muted-foreground"], ["surface-disabled"]],
  [["destructive", "success", "warning", "info"], ["background", "surface", "surface-raised"]],
  [["primary-foreground"], ["primary", "primary-hover", "primary-active"]],
  [["card-foreground"], ["card"]], [["popover-foreground"], ["popover"]], [["secondary-foreground"], ["secondary"]], [["accent-foreground"], ["accent"]],
  [["selected-foreground"], ["selected"]], [["selection-foreground"], ["selection"]], [["image-foreground"], ["image-background"]],
  [["success-foreground"], ["success"]], [["warning-foreground"], ["warning"]], [["destructive-foreground"], ["destructive"]], [["info-foreground"], ["info"]],
  [["navigation-foreground", "navigation-muted"], ["navigation-background"]], [["navigation-active-foreground"], ["navigation-active"]],
  [["sidebar-foreground", "navigation-muted"], ["sidebar-background"]], [["quick-action-foreground"], ["quick-action-background"]],
];
/** Edges, markers, focus and charts: 3:1. */
export const SHAPE_ON: typeof TEXT_ON = [
  [["input", "ring"], ["background", "background-secondary", "surface", "surface-raised"]],
  [["primary", "selected"], ["background", "surface"]],
  [["navigation-marker"], ["navigation-background", "sidebar-background"]],
  [["quick-action-background"], ["navigation-background", "sidebar-background"]],
  [["brand-mark", "brand-word"], ["background", "navigation-background", "sidebar-background"]],
  [["image-foreground"], ["image-background"]],
  [["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"], ["background", "surface"]],
];
