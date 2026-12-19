import Link from "next/link";

export default function NotFound() {
  return <main className="mx-auto max-w-md px-5 py-20"><h1>Diese Seite gibt es nicht</h1><Link href="/" className="mt-4 inline-flex min-h-11 items-center text-accent underline underline-offset-4">Zu Heute</Link></main>;
}
