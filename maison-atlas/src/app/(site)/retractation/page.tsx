import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/page";
import { WithdrawForm } from "@/components/withdraw-form";
export const metadata: Metadata = { title: "Renoncer au contrat", description: "Exercer votre droit de rétractation en ligne.", alternates: { canonical: "/retractation" } };
export default async function Retractation({ searchParams }: { searchParams: Promise<{ commande?: string }> }) {
  const { commande } = await searchParams;
  return <Page title="Renoncer au contrat" narrow intro={<>Vous avez quatorze jours après la réception, sans avoir à vous justifier. Les conditions sont dans la <Link href="/retours" className="underline underline-offset-4">politique de retour</Link>.</>}><WithdrawForm number={typeof commande === "string" ? commande.slice(0, 11) : ""} /></Page>;
}
