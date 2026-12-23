import type { ReactNode } from "react";
import { Localized } from "@/i18n/localized";

export default function FlowLayout({ children }: { children: ReactNode }) {
  return <Localized use={["common", "metadata", "styleProfile", "vocabulary"]}>{children}</Localized>;
}
