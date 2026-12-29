import type { Metadata } from "next";
import { resetPassword } from "@/actions/account";
import { ActionForm } from "@/components/form";
import { Page } from "@/components/page";
export const metadata: Metadata = { title: "Nouveau mot de passe", robots: { index: false }, referrer: "no-referrer" };
export default async function Nouveau({ searchParams }: { searchParams: Promise<{ cle?: string }> }) { const { cle } = await searchParams; return <Page title="Nouveau mot de passe" narrow><ActionForm action={resetPassword} submit="Enregistrer" hidden={{ key: typeof cle === "string" ? cle : "" }} fields={[{ name: "password", label: "Nouveau mot de passe", type: "password", autoComplete: "new-password", required: true, hint: "10 caractères au minimum." }]} /></Page>; }
