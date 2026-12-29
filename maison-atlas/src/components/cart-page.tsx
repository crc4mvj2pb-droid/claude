"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { euro } from "@/lib/money";
import { CartLines, useCart } from "./cart";

export function Promo() {
  const { cart, promo } = useCart(), [err, setErr] = useState<string | null>(null), [busy, start] = useTransition();
  if (cart?.promoCode && !cart.promoError) return <p className="flex justify-between" role="status"><span>Code {cart.promoCode} appliqué</span><button type="button" className="link text-muted" onClick={() => start(async () => { await promo(""); })}>Retirer</button></p>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); const c = String(new FormData(e.currentTarget).get("code") ?? "").trim(); if (c) start(async () => setErr(await promo(c))); else setErr("Saisissez un code."); }}>
      <label htmlFor="code" className="label">Code promotionnel</label>
      <div className="mt-1 flex gap-2"><input id="code" name="code" className="input uppercase" autoComplete="off" defaultValue={cart?.promoCode ?? ""} aria-describedby="code-e" /><button className="btn btn-line !min-h-0 !px-5" disabled={busy}>Appliquer</button></div>
      <p id="code-e" role="alert" className="error mt-2 empty:hidden">{err ?? cart?.promoError}</p>
    </form>);
}
export function Totals({ shipping }: { shipping?: number | null }) {
  const { cart } = useCart(); if (!cart) return null;
  const row = "flex justify-between gap-4";
  return (
    <dl className="grid gap-2">
      <div className={row}><dt>Sous-total</dt><dd className="num">{euro(cart.subtotal)}</dd></div>
      {cart.discount > 0 && <div className={row}><dt>Code {cart.promoCode}</dt><dd className="num">−{euro(cart.discount)}</dd></div>}
      <div className={row}><dt>Livraison</dt><dd className="num">{shipping === undefined || shipping === null ? (cart.freeShipping ? "Offerte" : "Selon le pays") : shipping === 0 ? "Offerte" : euro(shipping)}</dd></div>
      <div className={`${row} mt-3 border-t border-line pt-4 text-2xl font-light`}><dt>Total</dt><dd className="num">{euro(cart.subtotal - cart.discount + (shipping ?? 0))}</dd></div>
    </dl>);
}
export function CartPage() {
  const { cart } = useCart();
  if (!cart) return <p className="text-muted" role="status">Chargement du panier…</p>;
  if (!cart.items.length) return <div className="grid justify-items-start gap-6"><p className="text-2xl font-light">Votre panier est vide. Six villes vous attendent.</p><Link href="/collection" className="btn">Voir la collection</Link></div>;
  const blocked = cart.items.some((i) => i.stock < i.quantity);
  return (
    <div className="grid gap-x-[6vw] gap-y-12 lg:grid-cols-[1.6fr_1fr]">
      <div className="border-y border-line"><CartLines /></div>
      <div className="grid content-start gap-8 lg:sticky lg:top-28 lg:self-start"><Promo /><Totals />
        {blocked ? <p className="error" role="alert">Ajustez les articles signalés pour continuer.</p> : <Link href="/paiement" className="btn">Passer commande</Link>}
      </div>
    </div>);
}
