"use client";
import Link from "next/link";
import { useActionState, useId } from "react";
import { subscribe } from "@/actions/public";
import { Submit, Trap } from "./form";

export function Newsletter() {
  const [s, run] = useActionState(subscribe, undefined);
  const id = useId();
  if (s?.ok) return <p role="status" className="max-w-md text-xl font-light">{s.message}</p>;
  return (
    <form action={run} noValidate className="relative w-full max-w-xl">
      <Trap />
      <label htmlFor={id} className="label">Votre adresse email</label>
      <div className="flex items-end gap-4 border-b border-current">
        <input id={id} name="email" type="email" autoComplete="email" required className="min-h-13 w-full bg-transparent text-xl outline-none" aria-invalid={Boolean(s?.errors?.email)} aria-describedby={`${id}-d`} />
        <Submit className="link link-quiet mb-2.5 py-1 whitespace-nowrap">S'inscrire</Submit>
      </div>
      <p id={`${id}-d`} className="mt-3 text-base">{s?.errors?.email ?? s?.message ? <span className="error" role="alert">{s?.errors?.email ?? s?.message}</span> : <span className="text-muted">Désinscription en un clic. Voir la <Link href="/confidentialite" className="underline underline-offset-4">politique de confidentialité</Link>.</span>}</p>
    </form>
  );
}
