import Link from "next/link";
import { and, count, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { Head, Table } from "@/components/admin";
import { db, orders, type Order } from "@/db";
import { requirePermission } from "@/lib/auth";
import { euro } from "@/lib/money";
import { STATUS } from "@/lib/order-labels";
export const metadata = { title: "Commandes" };
const PER = 40;
export default async function Commandes({ searchParams }: { searchParams: Promise<{ etat?: string; q?: string; page?: string }> }) {
  await requirePermission("orders");
  const { etat = "", q = "", page = "1" } = await searchParams, n = Math.max(1, Number(page) || 1), like = `%${q.trim().replace(/[%_\\]/g, "\\$&")}%`;
  const w: (SQL | undefined)[] = [etat === "a-preparer" ? inArray(orders.status, ["paid", "preparing"]) : etat in STATUS ? eq(orders.status, etat as Order["status"]) : undefined, q.trim() ? or(ilike(orders.number, like), ilike(orders.email, like)) : undefined];
  const [rows, [tot]] = await Promise.all([db.select().from(orders).where(and(...w)).orderBy(desc(orders.createdAt)).limit(PER).offset((n - 1) * PER), db.select({ n: count() }).from(orders).where(and(...w))]);
  const url = (p: number) => `/admin/commandes?${new URLSearchParams({ etat, q, page: String(p) })}`, pages = Math.ceil((tot?.n ?? 0) / PER);
  return (<><Head title="Commandes" />
    <form className="mb-8 flex flex-wrap items-end gap-4"><div className="field"><label htmlFor="q">Numéro ou email</label><input id="q" name="q" defaultValue={q} className="input" /></div><div className="field"><label htmlFor="etat">État</label><select id="etat" name="etat" defaultValue={etat} className="input"><option value="">Tous</option><option value="a-preparer">À préparer</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div><button className="btn btn-line">Filtrer</button></form>
    <Table head={["Commande", "Date", "Client", "Total", "État"]} empty="Aucune commande ne correspond." rows={rows.map((o) => ({ key: o.id, cells: [<Link key="l" href={`/admin/commandes/${o.id}`} className="underline underline-offset-4">{o.number}</Link>, o.createdAt.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" }), <span key="c">{o.address.firstName} {o.address.lastName}<span className="block text-muted">{o.email}</span></span>, euro(o.totalCents), `${STATUS[o.status]}${o.livemode ? "" : " (test)"}`] }))} />
    {pages > 1 && <nav aria-label="Pages" className="mt-6 flex gap-6">{n > 1 && <Link className="link" href={url(n - 1)}>Plus récentes</Link>}<span>Page {n} sur {pages}</span>{n < pages && <Link className="link" href={url(n + 1)}>Plus anciennes</Link>}</nav>}</>);
}
