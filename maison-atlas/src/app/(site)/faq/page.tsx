import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/page";
import { euro } from "@/lib/money";
import { db, orEmpty, shippingRates } from "@/db";
import { asc, eq } from "drizzle-orm";
import { COUNTRIES } from "@/lib/forms";
export const revalidate = 3600;
export const metadata: Metadata = { title: "Questions fréquentes", description: "Choisir un parfum, livraison, paiement, retours : les réponses aux questions les plus courantes.", alternates: { canonical: "/faq" } };
export default async function Faq() {
  const rates = await orEmpty(() => db.select().from(shippingRates).where(eq(shippingRates.active, true)).orderBy(asc(shippingRates.position)));
  const ship = rates.map((r) => `${r.countries.map((c) => COUNTRIES[c] ?? c).join(", ")} : ${euro(r.priceCents)}${r.freeFromCents !== null ? `, offerte dès ${euro(r.freeFromCents)}` : ""}.`);
  const qa: [string, [string, React.ReactNode][]][] = [
    ["Les parfums", [
      ["Vos parfums sont-ils mixtes ?", "Oui. Les six fragrances sont unisexes : elles sont composées autour d'un lieu et d'un moment, pas d'un genre."],
      ["Comment choisir sans sentir ?", <>Partez de l'atmosphère, puis lisez les notes. Pour quelque chose de frais et minéral, regardez <Link href="/parfums/paris">Paris</Link> ou <Link href="/parfums/rome">Rome</Link>. Pour une douceur poudrée, <Link href="/parfums/london">London</Link>. Pour de la chaleur, <Link href="/parfums/mexico">Mexico</Link>. Pour du caractère, <Link href="/parfums/new-york">New York</Link>. Pour de la légèreté, <Link href="/parfums/tokyo">Tokyo</Link>.</>],
      ["Où trouver la liste des ingrédients et allergènes ?", <><span className="missing">À COMPLÉTER</span> La liste INCI de chaque parfum doit figurer sur l'étui et être publiée ici avant l'ouverture des ventes.</>],
      ["Comment conserver mon flacon ?", "À l'abri de la lumière directe et de la chaleur, bouchon fermé. Évitez la salle de bains, où la température varie beaucoup."],
    ]],
    ["Commande et livraison", [
      ["Où livrez-vous, et à quel prix ?", <>{ship.map((s) => <span key={s} className="block">{s}</span>)}</>],
      ["Comment payer ?", "Par carte bancaire, sur la page sécurisée de notre prestataire Stripe. Vos données de carte ne transitent jamais par notre site."],
      ["Faut-il créer un compte ?", "Non. Un compte permet seulement de retrouver vos commandes. Sans compte, le lien reçu par email donne accès au suivi."],
      ["Puis-je modifier une commande ?", <>Écrivez-nous dès que possible par le <Link href="/contact">formulaire de contact</Link>, avec votre numéro de commande. Une fois le colis préparé, ce n'est plus possible.</>],
    ]],
    ["Retours", [["Puis-je retourner un parfum ?", <>Vous disposez du délai légal de rétractation de 14 jours. Les conditions, notamment pour un flacon descellé, sont détaillées dans la <Link href="/retours">politique de retour</Link>.</>]]],
  ];
  return (
    <Page title="Questions fréquentes"><div className="grid gap-16">{qa.map(([t, l]) => (
      <section key={t} className="grid gap-6 md:grid-cols-[1fr_2fr]"><h2 className="text-3xl">{t}</h2><div className="border-t border-line">{l.map(([q, a]) => (
        <details key={q} className="group border-b border-line"><summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-xl [&::-webkit-details-marker]:hidden">{q}<span aria-hidden className="text-2xl font-light transition-transform duration-500 group-open:rotate-45">+</span></summary><div className="prose-atlas pb-7">{typeof a === "string" ? <p>{a}</p> : <div>{a}</div>}</div></details>))}</div></section>))}</div></Page>);
}
