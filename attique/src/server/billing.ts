import "server-only";
import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { PACKS, PLANS, type PackId, type PlanId } from "../lib/plans";
import type { User } from "./auth";
import { grant } from "./credits";
import { getDb, t } from "./db";
import { env } from "./env";
import { AppError } from "./http";

/**
 * Paiement Stripe. Actif dès que les clés et les identifiants de prix sont renseignés (.env.example).
 * L'application n'accorde rien au retour du navigateur : seul le webhook signé fait foi.
 */
const client = () => {
  if (!env.stripe) throw new AppError(503, "Le paiement en ligne n'est pas encore ouvert.", "payments_off");
  return new Stripe(env.stripe.secret);
};
const priceKey = (plan: PlanId, yearly: boolean) => `${plan}_${yearly ? "yearly" : "monthly"}`;

async function customer(stripe: Stripe, user: User) {
  if (user.stripeCustomerId) return user.stripeCustomerId;
  const c = await stripe.customers.create({ email: user.email ?? undefined, name: user.name ?? undefined, metadata: { userId: user.id } }, { idempotencyKey: `customer_${user.id}` });
  await (await getDb()).update(t.users).set({ stripeCustomerId: c.id }).where(eq(t.users.id, user.id));
  return c.id;
}

export async function checkout(user: User, item: { plan: PlanId; yearly: boolean } | { pack: PackId }) {
  const stripe = client();
  const key = "pack" in item ? item.pack : priceKey(item.plan, item.yearly), price = env.price(key);
  if (!price) throw new AppError(503, "Cette offre n'est pas encore disponible à l'achat.", "payments_off");
  if ("plan" in item && user.subscriptionId) return portal(user);
  const metadata = { userId: user.id, item: key };
  const s = await stripe.checkout.sessions.create({
    mode: "pack" in item ? "payment" : "subscription", customer: await customer(stripe, user), line_items: [{ price, quantity: 1 }],
    success_url: `${env.appUrl}/espace/abonnement?paiement=ok`, cancel_url: `${env.appUrl}/tarifs`, allow_promotion_codes: true, metadata,
    ...("plan" in item ? { subscription_data: { metadata } } : {}),
  });
  return s.url!;
}
export async function portal(user: User) {
  const stripe = client();
  if (!user.stripeCustomerId) throw new AppError(400, "Aucun abonnement à gérer.");
  return (await stripe.billingPortal.sessions.create({ customer: user.stripeCustomerId, return_url: `${env.appUrl}/espace/abonnement` })).url;
}

const planOfPrice = (id: string | undefined): PlanId | undefined =>
  PLANS.find((p) => p.id !== "free" && [true, false].some((y) => id && env.price(priceKey(p.id, y)) === id))?.id;

export async function handleWebhook(body: string, signature: string) {
  if (!env.stripe) throw new AppError(503, "Paiement désactivé.");
  let ev: Stripe.Event;
  try { ev = client().webhooks.constructEvent(body, signature, env.stripe.hook); } catch { throw new AppError(400, "Signature invalide."); }
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [fresh] = await tx.insert(t.billingEvents).values({ id: ev.id }).onConflictDoNothing().returning();
    if (!fresh) return;
    const cus = (o: { customer: string | { id: string } | null }) => (typeof o.customer === "string" ? o.customer : o.customer?.id) ?? "";
    if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
      const s = ev.data.object, pack = PACKS.find((p) => p.id === s.metadata?.item);
      if (s.mode === "payment" && s.payment_status === "paid" && pack && s.metadata?.userId) await grant(tx, s.metadata.userId, pack.credits, "pack", s.id);
    } else if (ev.type === "customer.subscription.created" || ev.type === "customer.subscription.updated" || ev.type === "customer.subscription.deleted") {
      const s = ev.data.object, item = s.items.data[0], id = planOfPrice(item?.price.id);
      const live = ev.type !== "customer.subscription.deleted" && ["active", "trialing", "past_due"].includes(s.status);
      if (live && !id) throw new Error(`Prix Stripe inconnu : ${item?.price.id}`);
      await tx.update(t.users).set(live
        ? { plan: id!, subscriptionId: s.id, planEndsAt: s.cancel_at_period_end ? new Date(item.current_period_end * 1000) : null }
        : { plan: "free", subscriptionId: null, planEndsAt: null }).where(eq(t.users.stripeCustomerId, cus(s)));
    } else if (ev.type === "invoice.paid") {
      // Crédits de la période : une écriture par facture réglée.
      const inv = ev.data.object;
      const [u] = await tx.select().from(t.users).where(eq(t.users.stripeCustomerId, cus(inv))).limit(1);
      const line = inv.lines.data.find((l) => planOfPrice(priceId(l)));
      const id = line && planOfPrice(priceId(line));
      // Les factures de prorata (changement de formule en cours de période) n'ouvrent pas de nouveaux crédits.
      if (u && id && ["subscription_create", "subscription_cycle"].includes(inv.billing_reason ?? "")) {
        const months = line.period.end - line.period.start > 200 * 86400 ? 12 : 1;
        await grant(tx, u.id, PLANS.find((p) => p.id === id)!.credits * months, "subscription", inv.id!);
      }
    }
  });
}
const priceId = (l: Stripe.InvoiceLineItem) => { const p = l.pricing?.price_details?.price; return typeof p === "string" ? p : p?.id; };
