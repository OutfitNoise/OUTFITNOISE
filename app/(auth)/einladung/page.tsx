import type { Metadata } from "next";
import { JoinForm } from "./join-form";

export const metadata: Metadata = { title: "Einladung" };
export default function Invitation() {
  return (
    <>
      <h1>Du bist eingeladen</h1>
      <p className="mt-3 text-muted">Leg dein eigenes Konto an. Deinen Schrank siehst nur du. Auch wer dich eingeladen hat, sieht ihn nicht.</p>
      <JoinForm />
    </>
  );
}
