import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { authPool } from "@/lib/db/pools";
import { env } from "@/lib/env";
import { RESET_MINUTES, sendPasswordResetMail } from "@/lib/auth/mail";

function create() {
  const { baseUrl, authSecret, smtpUrl } = env();
  const secure = baseUrl.startsWith("https://");
  return betterAuth({
    appName: "OUTFITNOISE",
    baseURL: baseUrl,
    secret: authSecret,
    trustedOrigins: [baseUrl],
    database: authPool(),
    telemetry: { enabled: false },
    user: {
      additionalFields: { role: { type: "string", required: false, input: false, defaultValue: "member" } },
    },
    emailAndPassword: {
      enabled: true,
      // Accounts are only created by registerAccount(), which consumes a setup code or an invitation.
      disableSignUp: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * RESET_MINUTES,
      sendResetPassword: smtpUrl ? async ({ user, url }) => sendPasswordResetMail(user, url) : undefined,
    },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24, cookieCache: { enabled: false } },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 300, max: 3 },
        "/reset-password": { window: 300, max: 5 },
        "/change-password": { window: 60, max: 5 },
      },
    },
    advanced: {
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure },
    },
    plugins: [nextCookies()],
  });
}

let instance: ReturnType<typeof create> | undefined;
export const auth = () => (instance ??= create());
