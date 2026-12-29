"use client";
import Link from "next/link";
import { useState } from "react";
import { BuyButton } from "@/components/app/forms";
import { PLANS } from "@/lib/plans";
export function Offers({ open, signed, current }: { open: boolean; signed: boolean; current: string | null }) {
  const [yearly, setYearly] = useState(true);
  return <div className="stack" style={{ justifyItems: "stretch" }}>
    <div className="switch" role="group" aria-label="Facturation" style={{ justifySelf: "start" }}><button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>Mensuel</button><button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>Annuel, 20 % de moins</button></div>
    <div className="offers">{PLANS.map((p) => { const price = yearly ? p.yearly : p.monthly, star = p.id === "home", cls = `btn ${star ? "btn-main" : "btn-line"}`; return (
      <article key={p.id} className={`offer ${star ? "offer-star on-dark" : ""}`}>
        <div><h2>{p.name}</h2><p className="sub">{p.audience}</p></div>
        <div><p className="price">{price} €<small>{p.monthly ? "par mois" : ""}</small></p><p className="sub" style={{ marginTop: ".6rem" }}>{p.monthly ? (yearly ? `${price * 12} € facturés une fois par an` : "Sans engagement") : "Pour toujours"}</p></div>
        <p>{p.pitch}</p>
        {current === p.id ? <span className={cls} aria-disabled="true">Votre formule</span> : p.id === "free" ? <Link href="/creer" className={cls}>Commencer</Link> : <BuyButton item={{ plan: p.id, yearly }} label={`Choisir ${p.name}`} className={cls} open={open} signed={signed} />}
      </article>); })}</div>
  </div>;
}
