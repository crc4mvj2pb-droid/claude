import type { Metadata } from "next";
import { confirmSubscription } from "@/actions/newsletter-links";
import { Page } from "@/components/page";
import { Submit } from "@/components/form";
export const metadata: Metadata = { title: "Confirmer votre inscription", robots: { index: false }, referrer: "no-referrer" };
export default async function P({ searchParams }: { searchParams: Promise<{ cle?: string; etat?: string }> }) {
  const { cle, etat } = await searchParams;
  return <Page title="Confirmer votre inscription" narrow>{etat === "ok" ? <p role="status">C'est confirmé. À bientôt dans votre boîte de réception.</p> : etat === "ko" || !cle ? <p role="alert">Ce lien n'est pas ou plus valable.</p> : <form action={confirmSubscription}><input type="hidden" name="cle" value={cle} /><Submit>Confirmer</Submit></form>}</Page>;
}
