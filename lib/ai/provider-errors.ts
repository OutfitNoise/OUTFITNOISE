import "server-only";
import { APICallError } from "ai";
import { AiError, type AiErrorCode } from "@/lib/ai/errors";

// Providers word the same refusal differently. The body is only matched here, never kept.
const NO_IMAGES = /image|vision|multi-?modal|modalit|content must be a string/i;
/** Crashes often echo parts of the request, so only an explicit phrase counts there. */
const NO_IMAGES_CRASH = /image input/i;
const NO_FORMAT = /response_format|response format|json_schema|json schema|structured output/i;
/** Same caution for a crash: the echoed request names response_format without rejecting it. */
const NO_FORMAT_CRASH = /(response_format|json_schema|structured output)[^{}]{0,60}(not supported|unsupported|not implemented)/i;
const NO_STREAM = /\bstream/i;
const NO_MODEL = /model.{0,120}(not (a )?(valid|found|exist)|does not exist|unknown|unavailable)|(invalid|unknown|not a valid) model/is;
const REFUSALS = new Set([400, 404, 415, 422, 500, 501]);

export function codeForResponse(status: number, body: string, sentImage: boolean): AiErrorCode {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 402 || status === 429) return "rate_limited";
  if (status === 408 || status === 504) return "timeout";
  // Before the image check, because a missing model may be called "llama-vision".
  if (REFUSALS.has(status) && NO_MODEL.test(body)) return "model_not_found";
  const noImages = status >= 500 ? NO_IMAGES_CRASH : NO_IMAGES;
  if (sentImage && REFUSALS.has(status) && noImages.test(body) && !NO_FORMAT.test(body)) return "images_unsupported";
  if (status === 404) return "model_not_found";
  return status < 300 ? "invalid_output" : "provider_error";
}

/** Anything thrown by the SDK becomes a code; the original error is dropped because it contains prompt and photo. */
export function toAiError(error: unknown, sentImage = false): AiError {
  if (error instanceof AiError) return error;
  if (APICallError.isInstance(error)) {
    // The SDK wraps what happens in the middle of a stream. The reason is known there already.
    if (error.cause instanceof AiError) return error.cause;
    if (error.statusCode === undefined) return new AiError("unreachable");
    const code = codeForResponse(error.statusCode, error.responseBody ?? "", sentImage);
    // The person only reads "an error", so the operator needs the number.
    if (code === "provider_error") console.warn("ai provider did not answer", { status: error.statusCode });
    return new AiError(code);
  }
  const name = error instanceof Error ? error.name : "";
  return new AiError(name === "TimeoutError" || name === "AbortError" ? "timeout" : "provider_error");
}

/** Whether the provider refuses to answer while it writes, for example OpenAI before an organisation is verified. */
export const rejectsStream = (error: unknown): boolean =>
  APICallError.isInstance(error) && [400, 403, 422].includes(error.statusCode ?? 0) && NO_STREAM.test(error.responseBody ?? "");

/**
 * Whether the same question without `response_format` is worth asking. Many servers reject it with a vague 400, so
 * every 400/422 counts unless it clearly names another reason.
 */
export function rejectsResponseFormat(error: unknown, sentImage: boolean): boolean {
  if (!APICallError.isInstance(error) || !REFUSALS.has(error.statusCode ?? 0)) return false;
  const status = error.statusCode!;
  const body = error.responseBody ?? "";
  if ((status >= 500 ? NO_FORMAT_CRASH : NO_FORMAT).test(body)) return true;
  return (status === 400 || status === 422) && codeForResponse(status, body, sentImage) === "provider_error";
}
