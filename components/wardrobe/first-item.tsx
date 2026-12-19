"use client";
import { useRouter } from "next/navigation";
import { Upload } from "./upload";

export function FirstItem() {
  const router = useRouter();
  return (
    <div className="mx-auto flex min-h-[80dvh] max-w-md flex-col justify-center px-5 pb-24">
      <h1>Fotografiere ein Teil, das du gern trägst</h1>
      <p className="mb-8 mt-3 text-muted">Leg es flach hin oder häng es an die Tür. Ein Foto und die Kategorie genügen.</p>
      <Upload onDone={() => router.refresh()} doneLabel="Weiter" />
    </div>
  );
}
