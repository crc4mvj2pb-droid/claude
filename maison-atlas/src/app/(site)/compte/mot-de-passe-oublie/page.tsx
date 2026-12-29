import type { Metadata } from "next";
import { forgot } from "@/actions/account";
import { ActionForm } from "@/components/form";
import { Page } from "@/components/page";
export const metadata: Metadata = { title: "Mot de passe oublié", robots: { index: false } };
export default function Oublie() { return <Page title="Mot de passe oublié" narrow intro="Nous vous envoyons un lien pour en choisir un nouveau."><ActionForm action={forgot} submit="Envoyer le lien" clearOnOk fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email", required: true }]} /></Page>; }
