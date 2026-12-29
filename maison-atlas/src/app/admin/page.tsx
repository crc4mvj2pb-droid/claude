import Link from "next/link";
import { and, asc, count, eq, gte, inArray, lte, sum } from "drizzle-orm";
import { Head, Sec, State, Table } from "@/components/admin";
import { db, messages, orders, products, subscribers, variants } from "@/db";
import { requirePermission } from "@/lib/auth";
import { emailReady } from "@/lib/email";
import { IS_PRODUCTION, SITE_URL, STRIPE_LIVE } from "@/lib/env";
import { euro } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getSettings, launchBlockers } from "@/lib/settings";
import { paymentState } from "@/lib/stripe";
export default async function Dashboard({ searchParams }: { searchParams: Promise<{ refus?: string }> }) {
  const u = await requirePermission("dashboard"), { refus } = await searchParams, since = new Date(Date.now() - 30 * 864e5);
  const [s, [rev], [todo], [msg], [subs], low] = await Promise.all([getSettings(),
    db.select({ n: count(), t: sum(orders.totalCents) }).from(orders).where(and(gte(orders.paidAt, since), eq(orders.livemode, true), inArray(orders.status, ["paid", "preparing", "shipped", "delivered"]))),
    db.select({ n: count() }).from(orders).where(inArray(orders.status, ["paid", "preparing"])), db.select({ n: count() }).from(messages).where(eq(messages.handled, false)), db.select({ n: count() }).from(subscribers).where(eq(subscribers.status, "confirmed")),
    db.select({ id: variants.id, pid: products.id, name: products.name, label: variants.label, stock: variants.stock }).from(variants).innerJoin(products, eq(products.id, variants.productId)).where(and(eq(variants.active, true), lte(variants.stock, 5))).orderBy(asc(variants.stock))]);
  const pay = paymentState(s), block = launchBlockers(s), stat = (l: string, v: string | number, href?: string) => <div className="grid gap-1"><dt className="text-muted">{l}</dt><dd className="num text-3xl font-light">{href ? <Link href={href} className="underline decoration-1 underline-offset-8">{v}</Link> : v}</dd></div>;
  return (<>
    <Head title="Vue d'ensemble" />{refus && <p role="alert" className="error mb-8">Votre rôle ne donne pas accès à cette page.</p>}
    <dl className="flex flex-wrap gap-x-16 gap-y-8">{can(u.role, "orders") && <>{stat("Ventes réelles, 30 jours", euro(Number(rev?.t ?? 0)))}{stat("Commandes réelles, 30 jours", rev?.n ?? 0)}{stat("À préparer", todo?.n ?? 0, "/admin/commandes?etat=a-preparer")}</>}{can(u.role, "customers") && stat("Messages à traiter", msg?.n ?? 0, "/admin/messages")}{can(u.role, "newsletter") && stat("Abonnés confirmés", subs?.n ?? 0, "/admin/newsletter")}</dl>
    {can(u.role, "settings") && <Sec title="Avant l'ouverture" intro={pay.mode === "live" ? "Les paiements réels sont actifs." : "Le site n'encaisse aucun paiement réel tant que cette liste n'est pas complète."}>
      <ul className="grid gap-2">
        <State ok={Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET)}>Stripe connecté ({pay.mode === "off" ? "paiement inactif" : pay.mode === "test" ? "mode test" : "mode réel"})</State>
        <State ok={STRIPE_LIVE}>Clés Stripe de production, après des essais complets en mode test</State>
        <State ok={emailReady()}>Envoi des emails (SMTP_URL et EMAIL_FROM)</State>
        <State ok={Boolean(process.env.CRON_SECRET)}>Tâche planifiée de réconciliation (CRON_SECRET)</State>
        <State ok={SITE_URL.startsWith("https://")}>Domaine définitif en HTTPS (SITE_URL)</State>
        <State ok={IS_PRODUCTION}>Environnement de production (APP_ENV=production)</State>
        <State ok={s.shop.photosOfficial}>Photographies officielles (facultatif : les images actuelles sont sous licence libre)</State>
        {block.map((b) => <State key={b} ok={false}>{b}</State>)}
      </ul>
      <p className="mt-6 flex gap-6"><Link className="link" href="/admin/entreprise">Compléter l'entreprise</Link><Link className="link" href="/admin/boutique">Confirmer et ouvrir</Link></p>
    </Sec>}
    {can(u.role, "catalog") && <Sec title="Stocks bas" intro="Cinq exemplaires ou moins."><Table head={["Parfum", "Format", "Stock"]} empty="Tous les formats sont bien approvisionnés." rows={low.map((v) => ({ key: v.id, cells: [<Link key="a" className="underline underline-offset-4" href={`/admin/parfums/${v.pid}#formats`}>{v.name}</Link>, v.label, v.stock || "Épuisé"] }))} /></Sec>}
  </>);
}
