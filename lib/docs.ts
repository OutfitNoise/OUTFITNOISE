import type { Locale } from "@/i18n/config";

/** Pages of https://docs.outfitnoise.app. The path is the same in every language. */
const PAGES = { start: "", firstSetup: "/getting-started/first-setup", ai: "/ai/connect" } as const;

export const docsUrl = (locale: Locale, page: keyof typeof PAGES = "start") => `https://docs.outfitnoise.app/${locale}${PAGES[page]}`;
