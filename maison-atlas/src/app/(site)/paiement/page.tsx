import type { Metadata } from "next";
import { Checkout } from "@/components/checkout";
import { Page } from "@/components/page";
import { currentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { paymentState } from "@/lib/stripe";
export const metadata: Metadata = { title: "Commande", robots: { index: false } };
export default async function Paiement({ searchParams }: { searchParams: Promise<{ annule?: string }> }) {
  const [u, s, q] = await Promise.all([currentUser(), getSettings(), searchParams]);
  return <Page title="Commande"><Checkout pay={paymentState(s)} cancelled={Boolean(q.annule)} defaults={u ? { email: u.email, firstName: u.firstName, lastName: u.lastName } : {}} /></Page>;
}
