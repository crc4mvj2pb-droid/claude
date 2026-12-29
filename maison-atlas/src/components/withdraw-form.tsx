"use client";
import { useActionState, useState } from "react";
import { withdraw } from "@/actions/public";
import { Field, Notice, Submit } from "./form";
export function WithdrawForm({ number }: { number: string }) {
  const [state, run] = useActionState(withdraw, undefined), [edit, setEdit] = useState<unknown>(null), v = state?.values;
  if (state?.ok) return <Notice state={state} />;
  if (v?.ready && edit !== state) return (
    <form action={run} className="grid gap-7"><p className="text-xl" role="status">Vous renoncez au contrat de la commande <strong className="num font-semibold">{v.number}</strong>, au nom de {v.name}. {v.scope ? `Articles concernés : ${v.scope}.` : "Toute la commande est concernée."} L'accusé de réception sera envoyé à {v.email}.</p>
      {["name", "email", "number", "scope"].map((k) => <input key={k} type="hidden" name={k} value={v[k] ?? ""} />)}<input type="hidden" name="step" value="confirm" />
      <div className="flex flex-wrap items-center gap-7"><Submit>Confirmer la rétractation</Submit><button type="button" className="link" onClick={() => setEdit(state)}>Corriger</button></div></form>);
  return (
    <form action={run} noValidate className="grid gap-5"><Notice state={state} /><div className="grid gap-5 sm:grid-cols-2">{[
      { name: "name", label: "Nom", autoComplete: "name", required: true, half: true }, { name: "email", label: "Email", type: "email", autoComplete: "email", required: true, half: true, hint: "Pour l'accusé de réception." },
      { name: "number", label: "Numéro de commande", required: true, defaultValue: number, hint: "Par exemple MA-7K2PXR4T." }, { name: "scope", label: "Articles concernés, si ce n'est pas toute la commande", rows: 2 }].map((f) => <Field key={f.name} f={f} state={state} />)}</div>
      <div><Submit>Continuer</Submit></div></form>);
}
