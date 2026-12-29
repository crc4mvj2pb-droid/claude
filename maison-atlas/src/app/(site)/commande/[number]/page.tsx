import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { OrderView } from "@/components/order-view";
import { Page } from "@/components/page";
import { AutoRefresh } from "@/components/auto-refresh";
import { db, orderItems, orders } from "@/db";
import { currentUser } from "@/lib/auth";
import { STATUS } from "@/lib/order-labels";
import { syncOrder } from "@/lib/orders";
import { sameString } from "@/lib/security";
export const metadata: Metadata = { title: "Votre commande", robots: { index: false }, referrer: "no-referrer" };
export default async function Commande({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ cle?: string }> }) {
  const { number } = await params, { cle } = await searchParams, u = await currentUser();
  const load = async () => (await db.select().from(orders).where(eq(orders.number, number)))[0];
  let o = await load();
  if (!o || !((typeof cle === "string" && sameString(cle, o.accessToken)) || (u && o.userId === u.id))) notFound();
  // Le webhook est la source normale ; s'il tarde, on demande directement à Stripe.
  if (o.status === "pending") { await syncOrder(o).catch(() => {}); o = (await load())!; }
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id));
  const paid = !["pending", "cancelled"].includes(o.status);
  return (
    <Page title={o.status === "pending" ? "Paiement en cours de validation" : o.status === "cancelled" ? "Commande annulée" : o.status === "paid" ? `Merci, ${o.address.firstName}.` : `Commande ${o.number}`}
      intro={<><p>{o.status === "pending" ? "Nous attendons la réponse de votre banque. Cette page se met à jour seule." : o.status === "cancelled" ? "Le paiement n'a pas abouti. Rien n'a été débité." : <>Commande <strong className="num font-semibold">{o.number}</strong>. {STATUS[o.status]}. La confirmation est adressée à {o.email}.</>}</p>{!o.livemode && paid && <p className="mt-4 border-l-2 border-current pl-4 text-lg">Commande de test : aucun montant n'a été débité.</p>}</>}>
      {o.status === "pending" && <AutoRefresh />}
      <OrderView o={o} items={items} />
      <p className="mt-14 flex flex-wrap gap-x-8 gap-y-3"><Link href={o.status === "cancelled" ? "/panier" : "/collection"} className="link">{o.status === "cancelled" ? "Revenir au panier" : "Revenir à la collection"}</Link>{["shipped", "delivered", "paid", "preparing"].includes(o.status) && <Link href={`/retractation?commande=${o.number}`} className="link">Renoncer au contrat ici</Link>}</p>
    </Page>);
}
