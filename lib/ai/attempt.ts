import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { aad, open, seal, type Sealed } from "@/lib/crypto/seal";
import { env } from "@/lib/env";

/** What both sign-ins at an AI provider need. The version of the key goes along, like with the API keys. */
export function sealJson(value: object, ...binding: string[]): Sealed & { keyVersion: number } {
  const { current, keys } = env().aiKeys;
  return { ...seal(keys.get(current)!, Buffer.from(JSON.stringify(value), "utf8"), aad(...binding, current)), keyVersion: current };
}
export function openJson<T>(sealed: Sealed & { keyVersion: number }, ...binding: string[]): T {
  return JSON.parse(open(env().aiKeys.keys.get(sealed.keyVersion)!, sealed, aad(...binding, sealed.keyVersion)).toString("utf8"));
}

export const secret = () => randomBytes(32).toString("base64url");
/** The provider learns only this until the end of the sign-in. */
export const challenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

const ATTEMPT_MS = 10 * 60_000;
type Kind = "chatgpt-attempt" | "openrouter-attempt";
/** What the browser keeps, sealed, between leaving for a provider and coming back. For one person and ten minutes. */
export function sealAttempt(kind: Kind, userId: string, attempt: object): string {
  const { keyVersion, iv, authTag, ciphertext } = sealJson({ ...attempt, at: Date.now() }, kind, userId);
  return [keyVersion, ...[iv, authTag, ciphertext].map((part) => part.toString("base64url"))].join(".");
}
/** Null: missing, too old, changed or from another person. */
export function openAttempt<T extends object>(kind: Kind, userId: string, stored: string | undefined): T | null {
  const [version, ...parts] = (stored ?? "").split(".");
  try {
    const [iv, authTag, ciphertext] = parts.map((part) => Buffer.from(part, "base64url"));
    const attempt = openJson<T & { at: number }>({ iv, authTag, ciphertext, keyVersion: Number(version) }, kind, userId);
    return Date.now() - attempt.at < ATTEMPT_MS ? attempt : null;
  } catch {
    return null;
  }
}
