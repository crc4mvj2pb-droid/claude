"use client";
import { useState, useTransition } from "react";
import { euro } from "@/lib/money";
import { Quantity, useCart } from "../cart";

type V = { id: number; label: string; priceCents: number; stock: number; volumeMl: number };
export function Buy({ name, variants, shipping }: { name: string; variants: V[]; shipping: { name: string; priceCents: number; freeFromCents: number | null }[] }) {
  const [id, setId] = useState((variants.find((v) => v.stock > 0) ?? variants[0])?.id), [qty, setQty] = useState(1), [error, setError] = useState("");
  const [busy, start] = useTransition(), { add } = useCart();
  const v = variants.find((x) => x.id === id);
  if (!v) return <p className="text-xl">Ce parfum n'est pas disponible à la vente pour le moment.</p>;
  const max = Math.min(10, v.stock);
  return (
    <form className="grid gap-8" onSubmit={(e) => { e.preventDefault(); setError(""); start(async () => setError((await add(v.id, qty)) ?? "")); }}>
      <fieldset className="grid gap-3"><legend className="mb-3 text-muted">Format</legend>
        <div className="grid grid-cols-2 gap-3">{variants.map((x) => (
          <label key={x.id} className="relative grid cursor-pointer gap-1 border border-line p-5 transition-colors duration-300 hover:border-fg has-checked:border-fg has-checked:bg-fg has-checked:text-bg has-focus-visible:outline-2 has-focus-visible:outline-offset-4">
            <input type="radio" name="format" value={x.id} checked={x.id === id} onChange={() => { setId(x.id); setQty(1); setError(""); }} className="absolute opacity-0" />
            <span className="num text-2xl font-light">{x.label}</span><span className="num">{euro(x.priceCents)}</span>
          </label>))}</div>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-5">
        <Quantity value={qty} max={Math.max(1, max)} onChange={setQty} label={`${name} ${v.label}`} disabled={!max} />
        <p role="status">{v.stock === 0 ? "Épuisé" : v.stock <= 5 ? `Plus que ${v.stock} en stock` : "En stock"}</p>
      </div>
      <button className="btn w-full" disabled={!max || busy} aria-busy={busy}>{!max ? "Épuisé" : busy ? "Un instant…" : `Ajouter au panier, ${euro(v.priceCents * qty)}`}</button>
      {error && <p className="error bg-paper px-3 py-2" role="alert">{error}</p>}
      <ul className="grid gap-1 text-base text-muted">{shipping.map((s) => <li key={s.name}>{s.name} : {euro(s.priceCents)}{s.freeFromCents !== null && `, offerte dès ${euro(s.freeFromCents)}`}</li>)}</ul>
    </form>
  );
}
