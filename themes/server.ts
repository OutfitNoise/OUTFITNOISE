import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { getPreferences } from "@/i18n/server";
import { env } from "@/lib/env";
import { DEFAULT_APPEARANCE, readAppearance, THEME_COOKIE, writeAppearance, type Appearance } from "./registry";

/** The look of the first byte: the account, then the cookie of this browser, then NOISE. */
export const getAppearance = cache(async (): Promise<Appearance> =>
  (await getPreferences()).appearance ?? readAppearance((await cookies()).get(THEME_COOKIE)?.value) ?? DEFAULT_APPEARANCE);

/** For the pages before the sign-in. It holds a name and a mode, nothing about the person. */
export async function rememberAppearance(appearance: Appearance) {
  (await cookies()).set(THEME_COOKIE, writeAppearance(appearance), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: env().baseUrl.startsWith("https://") });
}
