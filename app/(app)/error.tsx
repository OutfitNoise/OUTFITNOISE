"use client";
import { Button } from "@/components/ui";

export default function AppError({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto max-w-md px-5 py-20">
      <h1>Das hat nicht geklappt</h1>
      <p className="mt-3 text-muted">Dein Schrank ist unverändert. Prüfe deine Verbindung und versuch es noch einmal.</p>
      <Button look="primary" size="tall" className="mt-6" onClick={reset}>Nochmal versuchen</Button>
    </div>
  );
}
