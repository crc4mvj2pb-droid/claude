import type { Metadata } from "next";
import { contact } from "@/actions/public";
import { ActionForm } from "@/components/form";
import { Page } from "@/components/page";
import { getSettings } from "@/lib/settings";
export const revalidate = 3600;
export const metadata: Metadata = { title: "Contact", description: "Écrire à MAISON ATLAS : une question sur un parfum, une commande ou un retour.", alternates: { canonical: "/contact" } };
export default async function Contact() {
  const { company: c } = await getSettings();
  return (
    <Page title="Nous écrire" intro="Une question sur un parfum, une commande, un retour.">
      <div className="grid gap-16 md:grid-cols-[1.4fr_1fr]">
        <ActionForm action={contact} submit="Envoyer" trap clearOnOk fields={[
          { name: "name", label: "Nom", autoComplete: "name", required: true, half: true }, { name: "email", label: "Email", type: "email", autoComplete: "email", required: true, half: true },
          { name: "subject", label: "Sujet", required: true, hint: "Pour une commande, indiquez son numéro." }, { name: "body", label: "Message", rows: 7, required: true }]} />
        <div className="grid content-start gap-3 md:pl-[4vw]"><h2 className="text-2xl">Service client</h2>
          <p>{c.email ? <a className="link" href={`mailto:${c.email}`}>{c.email}</a> : <span className="missing">À COMPLÉTER : email</span>}</p><p>{c.phone || <span className="missing">À COMPLÉTER : téléphone</span>}</p><p className="max-w-[34ch] text-base text-muted">Vos informations servent uniquement à vous répondre.</p></div>
      </div>
    </Page>);
}
