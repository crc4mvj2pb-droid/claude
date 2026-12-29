"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { quote, startCheckout } from "@/actions/shop";
import { COUNTRIES } from "@/lib/forms";
import { euro } from "@/lib/money";
import type { PaymentState } from "@/lib/stripe";
import { useCart } from "./cart";
import { Totals } from "./cart-page";
import { Field, Notice, Submit, type FieldDef } from "./form";

export function Checkout({ pay, defaults, cancelled }: { pay: PaymentState; defaults: Record<string, string>; cancelled: boolean }) {
  const { cart, refresh } = useCart();
  const [state, run] = useActionState(startCheckout, undefined);
  const [country, setCountry] = useState("FR"), [ship, setShip] = useState<number | null>(null), [delay, setDelay] = useState("");
  const key = cart ? `${cart.subtotal}-${cart.discount}-${cart.promoCode}` : "";
  useEffect(() => { let on = true; if (key) quote(country).then((q) => { if (on) { setShip(q.shipping); setDelay(q.rate?.delay ?? ""); } }).catch(() => {}); return () => { on = false; }; }, [country, key]);
  useEffect(() => { if (state && !state.ok) refresh(); }, [state, refresh]);
  if (!cart) return <p className="text-muted" role="status">Chargement de votre commande…</p>;
  if (!cart.items.length) return <p className="text-xl">Votre panier est vide. <Link href="/collection" className="link">Voir la collection</Link></p>;
  const F = (f: FieldDef) => <Field key={f.name} f={{ ...f, defaultValue: defaults[f.name] }} state={state} />;
  const total = cart.subtotal - cart.discount + (ship ?? 0);
  return (
    <form action={run} noValidate className="grid gap-x-[6vw] gap-y-14 lg:grid-cols-[1.5fr_1fr]">
      <div className="grid content-start gap-12">
        {pay.mode === "off" && <p role="status" className="border-l-2 border-current pl-4 text-xl font-light">{pay.reason} Vous pouvez préparer votre panier, il sera conservé.</p>}
        {pay.mode === "test" && <p role="status" className="border border-current p-4">Mode test. Aucun paiement réel n'est possible : utilisez la carte 4242 4242 4242 4242, une date future et trois chiffres au choix.</p>}
        {cancelled && !state && <p role="status">Le paiement a été interrompu. Rien n'a été débité et votre panier est intact.</p>}
        <Notice state={state} />
        <fieldset className="grid gap-5"><legend className="mb-5 text-3xl font-light">Contact</legend>{F({ name: "email", label: "Email", type: "email", autoComplete: "email", required: true, hint: "Pour la confirmation et le suivi." })}</fieldset>
        <fieldset><legend className="mb-5 text-3xl font-light">Livraison</legend>
          <div className="grid gap-5 sm:grid-cols-2">
            {F({ name: "firstName", label: "Prénom", autoComplete: "given-name", required: true, half: true })}{F({ name: "lastName", label: "Nom", autoComplete: "family-name", required: true, half: true })}
            {F({ name: "line1", label: "Adresse", autoComplete: "address-line1", required: true })}{F({ name: "line2", label: "Complément d'adresse", autoComplete: "address-line2" })}
            {F({ name: "postalCode", label: "Code postal", autoComplete: "postal-code", required: true, half: true })}{F({ name: "city", label: "Ville", autoComplete: "address-level2", required: true, half: true })}
            <div className="field"><label htmlFor="country">Pays</label><select id="country" name="country" autoComplete="country" className="input" value={country} onChange={(e) => setCountry(e.target.value)}>{Object.entries(COUNTRIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            {F({ name: "phone", label: "Téléphone", type: "tel", autoComplete: "tel", half: true, hint: "Pour le livreur uniquement." })}
          </div>
        </fieldset>
      </div>
      <aside aria-label="Récapitulatif" className="grid content-start gap-8 lg:sticky lg:top-28 lg:self-start">
        <ul className="divide-y divide-line border-y border-line">{cart.items.map((i) => <li key={i.variantId} className="flex justify-between gap-4 py-4"><span><span className="uppercase">{i.name}</span>, {i.label} × {i.quantity}</span><span className="num">{euro(i.unitCents * i.quantity)}</span></li>)}</ul>
        <Totals shipping={ship} />{delay && <p className="text-base text-muted">{delay}</p>}
        <input type="hidden" name="total" value={total} />
        <div className="grid gap-2"><label className="flex items-start gap-3"><input type="checkbox" name="terms" required className="mt-1.5 size-4 shrink-0 accent-current" aria-invalid={Boolean(state?.errors?.terms)} aria-describedby="terms-e" /><span>J'accepte les <Link href="/cgv" target="_blank" className="underline underline-offset-4">conditions générales de vente</Link>.</span></label><p id="terms-e" className="error empty:hidden">{state?.errors?.terms}</p></div>
        {pay.mode === "off" || ship === null ? <button className="btn" disabled>{pay.mode === "off" ? "Paiement indisponible" : "Calcul de la livraison…"}</button> : <Submit>{`Commander et payer ${euro(total)}`}</Submit>}
        <p className="text-base text-muted">Paiement par carte sur la page sécurisée de Stripe. Nous ne voyons jamais vos données bancaires.</p>
      </aside>
    </form>);
}
