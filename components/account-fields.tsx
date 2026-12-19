import { Field, Input } from "@/components/ui";

export const AccountFields = () => (
  <>
    <Field label="Wie sollen wir dich nennen?"><Input name="name" autoComplete="name" maxLength={60} required /></Field>
    <Field label="E-Mail"><Input name="email" type="email" autoComplete="username" required /></Field>
    <Field label="Passwort" hint="Mindestens 10 Zeichen."><Input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></Field>
  </>
);
