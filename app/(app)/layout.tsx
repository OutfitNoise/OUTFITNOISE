import type { ReactNode } from "react";
import { Nav } from "@/components/nav";
import { requirePageUser } from "@/lib/auth/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requirePageUser();
  return (
    <>
      <a href="#inhalt" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-raised focus:p-3">Zum Inhalt</a>
      <main id="inhalt" className="min-h-dvh lg:pl-52">{children}</main>
      <Nav />
    </>
  );
}
