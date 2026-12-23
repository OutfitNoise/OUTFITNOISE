import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Localized } from "@/i18n/localized";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <Localized use={["common", "auth"]}>
      <header className="absolute end-0 top-0 z-30 pt-safe"><LanguageSwitcher className="m-2" /></header>
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
        <p className="mb-12 text-center"><BrandLogo variant="stacked" className="text-[length:42px]" /></p>
        {children}
      </main>
    </Localized>
  );
}
