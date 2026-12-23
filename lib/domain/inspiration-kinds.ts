export const MAX_PICTURES = 6;
/** What the pictures show: how the person dresses, or what they like on others. */
export const KINDS = ["worn", "liked"] as const;
export type Kind = (typeof KINDS)[number];
