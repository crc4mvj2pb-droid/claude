import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { login } from "@/actions/account";
import { ActionForm } from "@/components/form";
import { Page } from "@/components/page";
import { currentUser } from "@/lib/auth";
export const metadata: Metadata = { title: "Connexion", robots: { index: false } };
export default async function Connexion({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  if (await currentUser()) redirect("/compte");
  const { suite } = await searchParams;
  return <Page title="Connexion" narrow><ActionForm action={login} submit="Se connecter" hidden={{ next: typeof suite === "string" ? suite : "" }} fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email", required: true }, { name: "password", label: "Mot de passe", type: "password", autoComplete: "current-password", required: true }]} />
    <p className="mt-10 flex flex-wrap gap-x-8 gap-y-3"><Link href="/compte/inscription" className="link">Créer un compte</Link><Link href="/compte/mot-de-passe-oublie" className="link">Mot de passe oublié</Link></p></Page>;
}
