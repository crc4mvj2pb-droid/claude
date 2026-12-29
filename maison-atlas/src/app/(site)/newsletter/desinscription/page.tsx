import type { Metadata } from "next";
import { unsubscribe } from "@/actions/newsletter-links";
import { Page } from "@/components/page";
import { Submit } from "@/components/form";
export const metadata: Metadata = { title: "Se désinscrire de la lettre", robots: { index: false }, referrer: "no-referrer" };
export default async function P({ searchParams }: { searchParams: Promise<{ cle?: string; etat?: string }> }) {
  const { cle, etat } = await searchParams;
  return <Page title="Se désinscrire de la lettre" narrow>{etat === "ok" ? <p role="status">C'est fait. Vous ne recevrez plus notre lettre.</p> : etat === "ko" || !cle ? <p role="alert">Ce lien n'est pas ou plus valable.</p> : <form action={unsubscribe}><input type="hidden" name="cle" value={cle} /><Submit>Me désinscrire</Submit></form>}</Page>;
}
