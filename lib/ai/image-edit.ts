import "server-only";
import type { AiClient } from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import { codeForResponse } from "@/lib/ai/provider-errors";
import type { PictureDialect } from "@/lib/ai/search-dialect";

// https://developers.openai.com/api/reference/resources/images/methods/edit
// https://openrouter.ai/docs/api/api-reference/images/generate-an-image

const TIMEOUT_MS = 140_000;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** Sends one picture and returns the edited one, still unchecked. */
export async function editPicture(client: AiClient, dialect: PictureDialect, prompt: string, jpeg: Buffer): Promise<Buffer> {
  const url = `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  const shared = { model: client.modelName("image"), prompt, background: "transparent", output_format: "webp", quality: "medium", n: 1 };
  const [path, body] = dialect === "openai"
    ? ["/images/edits", { ...shared, images: [{ image_url: url }] }] as const
    : ["/images", { ...shared, input_references: [{ type: "image_url", image_url: { url } }] }] as const;
  const response = await client.postForPicture(path, body, AbortSignal.timeout(TIMEOUT_MS));
  if (!response.ok) {
    const code = codeForResponse(response.status, await response.text(), false);
    throw new AiError(code === "provider_error" && response.status < 500 ? "edit_unsupported" : code);
  }
  const answer = (await response.json().catch(() => null)) as unknown;
  if (!isObject(answer)) throw new AiError("invalid_output");
  const usage = isObject(answer.usage) ? answer.usage : {};
  await client.onUsage?.(Number(usage.input_tokens ?? usage.prompt_tokens) || 0, Number(usage.output_tokens ?? usage.completion_tokens) || 0);
  const first = Array.isArray(answer.data) ? (answer.data[0] as unknown) : null;
  // An address instead of the picture is not followed: nothing but the provider itself is asked with this photo.
  if (!isObject(first) || typeof first.b64_json !== "string" || !first.b64_json) throw new AiError("invalid_output");
  return Buffer.from(first.b64_json, "base64");
}
