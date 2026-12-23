import type { T } from "@/i18n/types";

/** What a reason teaches. Everything else only counts for this one combination. */
export const FEEDBACK_REASONS = {
  too_colorful: { verdict: -1, learn: { contrast: -0.25 } },
  too_plain: { verdict: -1, learn: { contrast: 0.25 } },
  not_my_style: { verdict: -1, learn: { tags: -0.15 } },
  wrong_colors: { verdict: -1, learn: { colors: -0.1 } },
  bad_fit: { verdict: -1, learn: {} },
  too_formal: { verdict: -1, learn: { formality: -0.25 } },
  too_casual: { verdict: -1, learn: { formality: 0.25 } },
  too_warm: { verdict: -1, learn: { warmth: -0.25 } },
  too_cold: { verdict: -1, learn: { warmth: 0.25 } },
  my_style: { verdict: 1, learn: { tags: 0.15 } },
  colors: { verdict: 1, learn: { colors: 0.2 } },
  comfortable: { verdict: 1, learn: {} },
} as const;
export type FeedbackReason = keyof typeof FEEDBACK_REASONS;
export const reasonLabel = (t: T, id: FeedbackReason): string => t(`feedback.reasons.${id}`);
export const isFeedbackReason = (value: string): value is FeedbackReason => Object.hasOwn(FEEDBACK_REASONS, value);

/** About what Noise AI said, not about a look. Nothing is learned from it; the next prompts read it. */
export const ANSWER_REASONS = {
  too_strict: { verdict: -1 }, too_vague: { verdict: -1 }, wrong_seen: { verdict: -1 },
  off_style: { verdict: -1 }, precise: { verdict: 1 }, new_idea: { verdict: 1 },
} as const;
export type AnswerReason = keyof typeof ANSWER_REASONS;
export const answerReasonLabel = (t: T, id: AnswerReason): string => t(`feedback.answers.${id}`);
export type AnswerFeedback = { verdict: 1 | -1; reasons: AnswerReason[]; note: string };
