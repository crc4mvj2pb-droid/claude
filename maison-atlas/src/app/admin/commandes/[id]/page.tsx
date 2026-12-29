import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { advanceOrder, checkOrder, noteOrder, refundOrder, resendOrderMail } from "@/actions/admin";
import { Head, Sec } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { OrderView } from "@/components/order-view";
import { db, orderItems, orders } from "@/db";
import { requirePermission } from "@/lib/auth";
import { dateFr, STATUS } from "@/lib/order-labels";
import { can } from "@/lib/permissions";
export const metadata = { title: "Commande" };
export default async function Commande({ params }: { params: Promise<{ id: string }> }) {
  const u = await requirePermission("orders"), { id } = await params;
  const [o] = z.uuid().safeParse(id).success ? await db.select().from(orders).where(eq(orders.id, id)) : []; if (!o) notFound();
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id)), h = { id: o.id }, paid = o.status === "paid" || o.status === "preparing";
  return (<><Head title={`Commande ${o.number}`} />
    <p className="mb-8">{STATUS[o.status]}. Passée le {dateFr(o.createdAt)}{o.paidAt && `, payée le ${dateFr(o.paidAt)}`}{o.shippedAt && `, expédiée le ${dateFr(o.shippedAt)}`}. <a className="underline underline-offset-4" href={`mailto:${o.email}`}>{o.email}</a>{o.address.phone && `, ${o.address.phone}`}{!o.livemode && <strong className="mt-3 block font-semibold">Commande de test : ne rien expédier.</strong>}</p>
    <OrderView o={o} items={items} />
    <Sec title="Étape suivante"><div className="grid max-w-xl gap-8">
      {o.status === "pending" && <><p>Le paiement n'est pas encore confirmé. Le stock est réservé environ 40 minutes.</p><ActionForm action={checkOrder} submit="Vérifier auprès de Stripe" quiet hidden={h} fields={[]} /></>}
      {o.status === "paid" && <ActionForm action={advanceOrder} submit="Commencer la préparation" hidden={{ ...h, to: "preparing" }} fields={[]} />}
      {paid && <ActionForm action={advanceOrder} submit="Marquer comme expédiée" quiet={o.status === "paid"} hidden={{ ...h, to: "shipped" }} fields={[{ name: "tracking", label: "Numéro de suivi", hint: "Le client reçoit un email." }]} />}
      {o.status === "shipped" && <ActionForm action={advanceOrder} submit="Marquer comme livrée" hidden={{ ...h, to: "delivered" }} fields={[]} />}
      {["delivered", "refunded", "cancelled"].includes(o.status) && <p>Cette commande est terminée.</p>}
      {o.paidAt && <ActionForm action={resendOrderMail} submit="Renvoyer la confirmation" quiet hidden={h} fields={[]} />}</div></Sec>
    <Sec title="Note interne"><div className="max-w-xl"><ActionForm action={noteOrder} submit="Enregistrer la note" quiet hidden={h} fields={[{ name: "note", label: "Note", rows: 3, defaultValue: o.note ?? "", hint: "Jamais visible par le client." }]} /></div></Sec>
    {can(u.role, "refund") && ["paid", "preparing", "shipped", "delivered"].includes(o.status) && <Sec title="Rembourser" intro="Le montant total est rendu au client par Stripe. L'opération est définitive."><div className="max-w-xl"><ActionForm action={refundOrder} submit="Rembourser intégralement" quiet hidden={h} fields={[{ name: "confirm", label: "Recopiez le numéro de commande", required: true, autoComplete: "off" }, { name: "restock", label: "Remettre les flacons en stock", type: "checkbox" }]} /></div></Sec>}</>);
}
