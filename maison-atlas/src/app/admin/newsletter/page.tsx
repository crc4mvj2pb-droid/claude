import Link from "next/link";
import { count, desc } from "drizzle-orm";
import { Head, Sec, Table } from "@/components/admin";
import { campaigns, db, subscribers } from "@/db";
import { requirePermission } from "@/lib/auth";
import { dateFr } from "@/lib/order-labels";
export const metadata = { title: "Newsletter" };
const S = { pending: "En attente de confirmation", confirmed: "Confirmé", unsubscribed: "Désinscrit" };
export default async function Newsletter() {
  await requirePermission("newsletter");
  const [cs, subs, by] = await Promise.all([db.select().from(campaigns).orderBy(desc(campaigns.createdAt)), db.select().from(subscribers).orderBy(desc(subscribers.consentAt)).limit(100), db.select({ s: subscribers.status, n: count() }).from(subscribers).groupBy(subscribers.status)]);
  return (<><Head title="Newsletter"><Link href="/admin/newsletter/nouveau" className="btn">Écrire une lettre</Link></Head>
    <Table head={["Objet", "Création", "État", "Envois"]} empty="Aucune lettre écrite." rows={cs.map((c) => ({ key: c.id, cells: [<Link key="l" className="underline underline-offset-4" href={`/admin/newsletter/${c.id}`}>{c.subject}</Link>, dateFr(c.createdAt), c.status === "sent" ? "Envoyée" : c.status === "sending" ? "Envoi interrompu" : "Brouillon", `${c.sent} envoyés, ${c.failed} en échec`] }))} />
    <Sec title="Abonnés" intro={<>{by.map((b) => `${S[b.s]} : ${b.n}`).join(", ") || "Personne pour l'instant"}. Seules les adresses confirmées reçoivent la lettre. <a className="underline underline-offset-4" href="/admin/newsletter/export" download>Exporter les confirmés (CSV)</a></>}><Table head={["Email", "État", "Inscription"]} empty="Aucun abonné." rows={subs.map((s) => ({ key: s.id, cells: [s.email, S[s.status], dateFr(s.consentAt)] }))} /></Sec></>);
}
