import type { Metadata } from "next";
import Link from "next/link";
import { register } from "@/actions/account";
import { ActionForm } from "@/components/form";
import { Page } from "@/components/page";
export const metadata: Metadata = { title: "Créer un compte", robots: { index: false } };
export default function Inscription() {
  return <Page title="Créer un compte" narrow intro="Pour retrouver vos commandes. Rien n'est obligatoire pour acheter."><ActionForm action={register} submit="Créer mon compte" trap fields={[
    { name: "firstName", label: "Prénom", autoComplete: "given-name", required: true, half: true }, { name: "lastName", label: "Nom", autoComplete: "family-name", required: true, half: true },
    { name: "email", label: "Email", type: "email", autoComplete: "email", required: true }, { name: "password", label: "Mot de passe", type: "password", autoComplete: "new-password", required: true, hint: "10 caractères au minimum." }]} />
    <p className="mt-8 text-base text-muted">Vos données servent à gérer votre compte et vos commandes. <Link href="/confidentialite" className="underline underline-offset-4">En savoir plus</Link></p></Page>;
}
