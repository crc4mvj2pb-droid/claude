import type { Metadata } from "next";
import { BuyButton } from "@/components/app/forms";
import { Footer, Header } from "@/components/site/chrome";
import { Offers } from "@/components/site/Pricing";
import { FORMAT_LABEL, PACKS, PLANS, type Plan } from "@/lib/plans";
import { currentUser, userPlan } from "@/server/auth";
import { capabilities } from "@/server/env";
export const metadata: Metadata = { title: "Tarifs", description: "Commencez gratuitement, puis choisissez la formule adaptée à votre projet ou à votre agence." };
export default async function Page() {
  const u = await currentUser(), cap = capabilities(), signed = !!u && !u.guest;
  const rows: [string, (p: Plan) => string][] = [
    ["Crédits", (p) => (p.monthly ? `${p.credits} par mois` : `${p.credits} offerts, une fois`)], ["Projets enregistrés", (p) => (p.projects === null ? "Illimités" : `${p.projects}`)],
    ["Studio 3D, visite et matières", () => "Compris"], ["Rendu photoréaliste sur votre appareil", () => "Sans limite"], ["Taille des rendus sur votre appareil", (p) => `Jusqu'à ${Math.min(1920, p.maxRender)} pixels`], ["Images sans filigrane", (p) => (p.watermark ? "Non" : "Oui")],
    ...(cap.cycles ? [["Rendu Cycles sur nos serveurs", (p: Plan) => (p.cycles ? "Un crédit par image" : "Non")] as [string, (p: Plan) => string]] : []), ["Formats d'export", (p) => p.exports.map((f) => FORMAT_LABEL[f].name).join(", ")],
  ];
  return <><Header current="/tarifs" /><main id="contenu" className="page">
    <div className="page-head"><h1>Un crédit, un plan reconstruit</h1><p className="lede muted">Tourner, visiter, changer les matières et calculer des rendus sur votre appareil ne coûte aucun crédit.</p>{!cap.payments && <p className="notice">Le paiement en ligne n&apos;est pas encore ouvert. La formule Découverte est pleinement utilisable dès maintenant.</p>}</div>
    <Offers open={cap.payments} signed={signed} current={signed ? userPlan(u).id : null} />
    <section className="stack" style={{ justifyItems: "stretch" }}><h2 style={{ fontSize: "var(--t3)" }}>Ce que comprend chaque formule</h2><div className="table-wrap"><table className="table"><thead><tr><td />{PLANS.map((p) => <th key={p.id} scope="col">{p.name}</th>)}</tr></thead><tbody>{rows.map(([l, f]) => <tr key={l}><th scope="row">{l}</th>{PLANS.map((p) => <td key={p.id}>{f(p)}</td>)}</tr>)}</tbody></table></div></section>
    <section className="stack" id="credits" style={{ justifyItems: "stretch" }}><h2 style={{ fontSize: "var(--t3)" }}>Des crédits en plus</h2><p className="muted">Achetés une fois, valables sans limite de durée, avec ou sans abonnement.</p><div className="packs">{PACKS.map((p) => <div key={p.id} className="pack"><div><h3>{p.credits} crédits</h3><p className="muted">{p.price} €, soit {(p.price / p.credits).toLocaleString("fr-FR", { minimumFractionDigits: 2 })} € l&apos;un</p></div><BuyButton item={{ pack: p.id }} label="Acheter" className="btn btn-line" open={cap.payments} signed={signed} /></div>)}</div></section>
    <dl className="faq"><div><dt><h3>Et si mon plan n&apos;est pas reconnu ?</h3></dt><dd>Le crédit est rendu automatiquement, et le site vous explique ce qui a bloqué.</dd></div><div><dt><h3>Puis-je arrêter quand je veux ?</h3></dt><dd>Oui. La formule reste active jusqu&apos;à la fin de la période payée, et vos projets restent consultables.</dd></div><div><dt><h3>À qui appartiennent les modèles ?</h3></dt><dd>À vous. Les plans importés restent privés et ne servent à entraîner aucun modèle.</dd></div><div><dt><h3>Le modèle suffit-il pour un permis ?</h3></dt><dd>Non. Il sert à se projeter et à dialoguer. Les pièces réglementaires restent l&apos;affaire d&apos;un professionnel.</dd></div></dl>
  </main><Footer /></>;
}
