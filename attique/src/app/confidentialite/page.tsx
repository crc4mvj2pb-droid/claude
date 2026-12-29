import type { Metadata } from "next";
import { Footer, Header } from "@/components/site/chrome";
import { capabilities, env } from "@/server/env";
export const metadata: Metadata = { title: "Vos données" };
export default function Page() {
  const c = capabilities();
  return <><Header /><main id="contenu" className="page prose"><div className="page-head"><h1>Vos données</h1><p className="lede muted">Ce que le service enregistre réellement, et pourquoi.</p></div>
    <section><h2>Vos plans et modèles</h2><p>Les fichiers importés, les modèles et les rendus sont liés à votre compte et accessibles à vous seul. Supprimer un projet efface ses fichiers. Supprimer votre compte efface tout.{env.netlify && " Le site, sa base et vos fichiers sont hébergés par Netlify, aux États-Unis."}</p></section>
    <section><h2>L&apos;analyse</h2><p>{c.vision ? "Les pages que vous choisissez sont lues par notre moteur géométrique, puis transmises à Anthropic, qui fournit le modèle de vision chargé d'interpréter le plan." : "Les plans sont lus par notre propre moteur géométrique, sur notre serveur. Ils ne sont transmis à aucun service extérieur."}</p></section>
    <section><h2>Votre compte</h2><p>Nous gardons votre nom, votre adresse e-mail et une empreinte chiffrée de votre mot de passe. {c.payments && "Le paiement est traité par Stripe : nous ne voyons jamais votre carte."}</p></section>
    <section><h2>Les cookies</h2><p>Un seul cookie, indispensable à la connexion. Pas de mesure d&apos;audience, pas de publicité.</p></section>
  </main><Footer /></>;
}
