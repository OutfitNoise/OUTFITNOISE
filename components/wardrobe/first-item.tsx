"use client";
import { useRouter } from "next/navigation";
import { Upload } from "./upload";

export function FirstItem() {
  const router = useRouter();
  return (
    <div className="page flex min-h-[80dvh] max-w-xl flex-col justify-center">
      <h1>Fotografiere ein Teil, das du gern trägst</h1>
      <p className="mb-8 mt-3 text-secondary">Leg es flach hin oder häng es an die Tür. Ein Foto und die Kategorie genügen.</p>
      <Upload onDone={() => router.refresh()} doneLabel="Weiter" />
    </div>
  );
}
