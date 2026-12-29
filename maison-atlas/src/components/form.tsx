"use client";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/forms";

export type Action = (s: FormState, fd: FormData) => Promise<FormState>;
export type FieldDef = { name: string; label: string; type?: string; autoComplete?: string; required?: boolean; defaultValue?: string; rows?: number; hint?: string; options?: [string, string][]; half?: boolean; checked?: boolean; list?: string; preview?: boolean; min?: string; inputMode?: "numeric" | "decimal" | "tel" };

export function Field({ f, state }: { f: FieldDef; state?: FormState }) {
  const id = useId(), err = state?.errors?.[f.name], def = state?.values?.[f.name] ?? f.defaultValue ?? "";
  const [seen, setSeen] = useState(def);
  const p = { id, name: f.name, className: "input", required: f.required, autoComplete: f.autoComplete, "aria-invalid": Boolean(err), "aria-describedby": err || f.hint ? `${id}-d` : undefined };
  if (f.type === "checkbox") {
    const on = state?.values ? state.values[f.name] === "on" : Boolean(f.checked);
    return <div className={f.half ? "self-end" : "sm:col-span-2"}><label className="flex items-start gap-3"><input key={String(on)} id={id} type="checkbox" name={f.name} defaultChecked={on} className="mt-1.5 size-4 shrink-0 accent-current" aria-invalid={Boolean(err)} aria-describedby={err || f.hint ? `${id}-d` : undefined} /><span>{f.label}</span></label>{(err || f.hint) && <p id={`${id}-d`} className={err ? "error" : "text-muted ml-7 text-base"}>{err ?? f.hint}</p>}</div>;
  }
  return (
    <div className={`field ${f.half ? "" : "sm:col-span-2"}`}>
      <label htmlFor={id}>{f.label}{!f.required && f.type !== "hidden" && <span> (facultatif)</span>}</label>
      {f.options ? <select {...p} key={def} defaultValue={def}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        : f.rows ? <textarea {...p} rows={f.rows} defaultValue={def} /> : <input {...p} type={f.type ?? "text"} list={f.list} inputMode={f.inputMode} defaultValue={f.type === "password" ? undefined : def} onChange={f.preview ? (e) => setSeen(e.target.value) : undefined} />}
      {f.preview && /^\/(images|media)\//.test(seen) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={seen} alt="" className="mt-1 h-28 w-auto object-cover" loading="lazy" />)}
      {err ? <p id={`${id}-d`} className="error">{err}</p> : f.hint ? <p id={`${id}-d`} className="text-muted text-base">{f.hint}</p> : null}
    </div>
  );
}
export function Submit({ children, className = "btn", name, value }: { children: ReactNode; className?: string; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending} name={name} value={value} aria-busy={pending}>{pending ? "Un instant…" : children}</button>;
}
export const Trap = () => <div aria-hidden className="absolute -left-[9999px]"><label>Ne pas remplir<input name="website" tabIndex={-1} autoComplete="off" /></label></div>;

export function Notice({ state }: { state: FormState }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (state?.message && !state.ok) ref.current?.focus(); }, [state]);
  return state?.message ? <p ref={ref} tabIndex={-1} role={state.ok ? "status" : "alert"} className={`outline-none ${state.ok ? "border-l-2 border-current pl-4" : "error"}`}>{state.message}</p> : null;
}

/** Formulaire standard : champs, erreurs par champ, conservation de la saisie. */
export function ActionForm({ action, fields, submit, children, hidden, trap, clearOnOk, className = "", quiet }: { action: Action; fields: FieldDef[]; submit: string; children?: ReactNode; hidden?: Record<string, string>; trap?: boolean; clearOnOk?: boolean; className?: string; quiet?: boolean }) {
  const [state, run] = useActionState(action, undefined);
  if (clearOnOk && state?.ok) return <Notice state={state} />;
  return (
    <form action={run} noValidate className={`relative grid gap-5 ${className}`}>
      <Notice state={state} />
      {trap && <Trap />}
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="grid gap-5 sm:grid-cols-2">{fields.map((f) => <Field key={f.name} f={f} state={state} />)}</div>
      {children}
      <div><Submit className={quiet ? "btn btn-line" : "btn"}>{submit}</Submit></div>
    </form>
  );
}
