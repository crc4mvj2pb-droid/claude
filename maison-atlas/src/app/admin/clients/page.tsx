import Link from "next/link";
import { count, desc, eq, ilike, inArray, or, sql, and } from "drizzle-orm";
import { Head, Table } from "@/components/admin";
import { db, orders, users } from "@/db";
import { requirePermission } from "@/lib/auth";
import { euro } from "@/lib/money";
import { dateFr } from "@/lib/order-labels";
export const metadata = { title: "Clients" };
export default async function Clients({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requirePermission("customers");
  const { q = "" } = await searchParams, like = `%${q.trim().replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await db.select({ id: users.id, email: users.email, first: users.firstName, last: users.lastName, at: users.createdAt, n: count(orders.id), total: sql<number>`coalesce(sum(${orders.totalCents}), 0)::int` }).from(users)
    .leftJoin(orders, and(eq(orders.userId, users.id), inArray(orders.status, ["paid", "preparing", "shipped", "delivered"]))).where(q.trim() ? or(ilike(users.email, like), ilike(users.lastName, like), ilike(users.firstName, like)) : undefined).groupBy(users.id).orderBy(desc(users.createdAt)).limit(200);
  return (<><Head title="Clients" /><p className="mb-6 max-w-[60ch] text-base text-muted">Comptes créés sur le site, 200 au maximum. Les achats sans compte se trouvent dans Commandes.</p>
    <form className="mb-8 flex flex-wrap items-end gap-4"><div className="field"><label htmlFor="q">Nom ou email</label><input id="q" name="q" defaultValue={q} className="input" /></div><button className="btn btn-line">Chercher</button></form>
    <Table head={["Client", "Email", "Inscription", "Commandes", "Total"]} empty="Aucun client ne correspond." rows={rows.map((r) => ({ key: r.id, cells: [`${r.first} ${r.last}`.trim() || "Sans nom", r.email, dateFr(r.at), r.n ? <Link key="o" className="underline underline-offset-4" href={`/admin/commandes?q=${encodeURIComponent(r.email)}`}>{r.n}</Link> : 0, euro(r.total)] }))} /></>);
}
