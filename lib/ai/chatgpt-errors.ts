/** Free of server imports so that the settings can name the address and the reasons. */
/** Nothing listens here, on purpose. OpenAI allows only an address on the person's own computer. */
export const CHATGPT_CALLBACK = "http://127.0.0.1:14551/auth/callback";
export const CHATGPT_USAGE_URL = "https://chatgpt.com/settings/usage";
/** The attempt of the browser between leaving for OpenAI and pasting the address. */
export const CHATGPT_COOKIE = "garderobe.chatgpt";

/** Why a sign-in did not work. The sentences are under settings.ai.chatgpt.errors. */
export type SignInProblem = "address" | "attempt" | "denied" | "permission" | "account" | "refused";
/** Carries a name and nothing else, like AiError: the address holds a code. */
export class SignInError extends Error {
  override readonly name = "SignInError";
  constructor(readonly problem: SignInProblem) {
    super(problem);
  }
}
