import Link from "next/link";
import { buttonStyle } from "@/components/style";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-4 py-20">
      <p className="meta text-muted">404</p>
      <h1>Diese Seite gibt es nicht</h1>
      <Link href="/" className={buttonStyle({ look: "primary", size: "tall", className: "mt-6" })}>Zu Heute</Link>
    </main>
  );
}
