import { eq } from "drizzle-orm";
import { db, orderItems, orders, subscribers } from "@/db";
import { currentUser } from "@/lib/auth";
/** Droit d'accès et à la portabilité (RGPD, art. 15 et 20). */
export async function GET() {
  const u = await currentUser();
  if (!u) return new Response("Connexion nécessaire.", { status: 401 });
  const { passwordHash: _p, ...profil } = u;
  const os = await db.select().from(orders).where(eq(orders.userId, u.id));
  const commandes = await Promise.all(os.map(async ({ accessToken: _a, note: _n, cartId: _c, ...o }) => ({ ...o, articles: await db.select().from(orderItems).where(eq(orderItems.orderId, o.id)) })));
  const newsletter = (await db.select({ email: subscribers.email, statut: subscribers.status, consentement: subscribers.consentAt }).from(subscribers).where(eq(subscribers.email, u.email)))[0] ?? null;
  // Les messages de contact ne sont pas joints : leur adresse n'est pas vérifiée, ils pourraient appartenir à quelqu'un d'autre.
  return new Response(JSON.stringify({ profil, commandes, newsletter }, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="maison-atlas-mes-donnees.json"', "Cache-Control": "private, no-store" } });
}
