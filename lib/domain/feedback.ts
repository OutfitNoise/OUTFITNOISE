/** What a reason teaches. Everything else only counts for this one combination. */
export const FEEDBACK_REASONS = {
  too_colorful: { verdict: -1, label: "Zu auffällig", learn: { contrast: -0.25 } },
  too_plain: { verdict: -1, label: "Zu langweilig", learn: { contrast: 0.25 } },
  not_my_style: { verdict: -1, label: "Nicht mein Stil", learn: { tags: -0.15 } },
  wrong_colors: { verdict: -1, label: "Falsche Farben", learn: { colors: -0.1 } },
  bad_fit: { verdict: -1, label: "Sitzt nicht gut", learn: {} },
  too_formal: { verdict: -1, label: "Zu schick", learn: { formality: -0.25 } },
  too_casual: { verdict: -1, label: "Zu leger", learn: { formality: 0.25 } },
  too_warm: { verdict: -1, label: "Zu warm", learn: { warmth: -0.25 } },
  too_cold: { verdict: -1, label: "Zu kalt", learn: { warmth: 0.25 } },
  my_style: { verdict: 1, label: "Mein Stil", learn: { tags: 0.15 } },
  colors: { verdict: 1, label: "Die Farben", learn: { colors: 0.2 } },
  comfortable: { verdict: 1, label: "Bequem", learn: {} },
} as const;
export type FeedbackReason = keyof typeof FEEDBACK_REASONS;
export const isFeedbackReason = (value: string): value is FeedbackReason => Object.hasOwn(FEEDBACK_REASONS, value);

/** About what Noise AI said, not about a look. Nothing is learned from it; the next prompts read it. */
export const ANSWER_REASONS = {
  too_strict: { verdict: -1, label: "Zu streng" }, too_vague: { verdict: -1, label: "Zu allgemein" }, wrong_seen: { verdict: -1, label: "Falsch erkannt" },
  off_style: { verdict: -1, label: "Nicht mein Stil" }, precise: { verdict: 1, label: "Trifft es genau" }, new_idea: { verdict: 1, label: "Neue Idee" },
} as const;
export type AnswerReason = keyof typeof ANSWER_REASONS;
export type AnswerFeedback = { verdict: 1 | -1; reasons: AnswerReason[]; note: string };
