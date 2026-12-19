import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <p className="mb-12 text-center"><BrandLogo variant="stacked" className="text-[length:42px]" /></p>
      {children}
    </main>
  );
}
