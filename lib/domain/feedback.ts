/** What a reason teaches. Everything else only counts for this one combination. */
export const FEEDBACK_REASONS = {
  too_colorful: { verdict: -1, label: "Zu viel Kontrast", learn: { contrast: -0.25 } },
  too_plain: { verdict: -1, label: "Zu eintönig", learn: { contrast: 0.25 } },
  too_formal: { verdict: -1, label: "Zu schick", learn: { formality: -0.25 } },
  too_casual: { verdict: -1, label: "Zu leger", learn: { formality: 0.25 } },
  too_warm: { verdict: -1, label: "Zu warm", learn: { warmth: -0.25 } },
  too_cold: { verdict: -1, label: "Zu kalt", learn: { warmth: 0.25 } },
  bad_fit: { verdict: -1, label: "Sitzt nicht gut", learn: {} },
  colors: { verdict: 1, label: "Die Farben", learn: "colors" },
  comfortable: { verdict: 1, label: "Bequem", learn: {} },
} as const;
export type FeedbackReason = keyof typeof FEEDBACK_REASONS;
export const isFeedbackReason = (value: string): value is FeedbackReason => value in FEEDBACK_REASONS;
