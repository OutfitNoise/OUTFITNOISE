import type { Metadata } from "next";
import type { ReactNode } from "react";
import { MessagesProvider } from "@/i18n/client";
import { pickMessages, type Messages, type Namespace } from "@/i18n/messages";
import { getPreferences, getT } from "@/i18n/server";

/** Sends the named messages to the client components below. Layouts send what every page needs, pages add their own. */
export async function Localized({ use, children }: { use: readonly Namespace[]; children: ReactNode }) {
  const preferences = await getPreferences();
  return <MessagesProvider preferences={preferences} messages={pickMessages(preferences.locale, use)}>{children}</MessagesProvider>;
}

/** `export const generateMetadata = titled("settings")` */
export const titled = (key: keyof Messages["metadata"]) => async (): Promise<Metadata> => ({ title: (await getT())(`metadata.${key}`) });
