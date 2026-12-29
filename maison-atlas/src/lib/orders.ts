import "server-only";
import { randomInt } from "node:crypto";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { cartItems, carts, db, orderItems, orders, passwordResets, products, promoCodes, rateLimits, sessions, shippingRates, variants, type Address, type Order, type Tx } from "@/db";
import { orderPaidMail, orderUrl } from "./email";
import { SITE_URL, STRIPE_LIVE } from "./env";
import { promoError, totals } from "./money";
import { token } from "./security";
import { stripe } from "./stripe";

export class CheckoutError extends Error {}
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const orderNumber = () => `MA-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;

/** Crée la commande et réserve le stock dans une seule transaction. */
export async function createOrder(input: { cartId: string; email: string; userId: string | null; address: Address; expectedTotal: number }) {
  return db.transaction(async (tx) => {
    const rows = await tx.select({ v: variants, p: products, quantity: cartItems.quantity }).from(cartItems)
      .innerJoin(variants, eq(variants.id, cartItems.variantId)).innerJoin(products, eq(products.id, variants.productId))
      .where(eq(cartItems.cartId, input.cartId)).orderBy(variants.id).for("update", { of: variants });
    if (!rows.length) throw new CheckoutError("Votre panier est vide.");
    for (const r of rows) {
      if (!r.v.active || r.p.status !== "published" || r.v.stock < r.quantity)
        throw new CheckoutError(`${r.p.name} ${r.v.label} : ${r.v.stock > 0 ? `il ne reste que ${r.v.stock} exemplaire${r.v.stock > 1 ? "s" : ""}` : "épuisé"}. Ajustez votre panier.`);
      await tx.update(variants).set({ stock: sql`${variants.stock} - ${r.quantity}` }).where(eq(variants.id, r.v.id));
    }
    const rate = (await tx.select().from(shippingRates).where(eq(shippingRates.active, true)).orderBy(shippingRates.position)).find((r) => r.countries.includes(input.address.country));
    if (!rate) throw new CheckoutError("Nous ne livrons pas encore dans ce pays.");
    const lines = rows.map((r) => ({ unitCents: r.v.priceCents, quantity: r.quantity }));
    const [cart] = await tx.select().from(carts).where(eq(carts.id, input.cartId));
    let promo = null;
    if (cart?.promoCode) {
      const [p] = await tx.select().from(promoCodes).where(eq(promoCodes.code, cart.promoCode)).for("update");
      const err = promoError(p, totals(lines, null, null).subtotal);
      if (err || !p) throw new CheckoutError(`${err ?? "Code indisponible."} Retirez le code pour continuer.`);
      await tx.update(promoCodes).set({ uses: sql`${promoCodes.uses} + 1` }).where(eq(promoCodes.id, p.id));
      promo = p;
    }
    const t = totals(lines, promo, rate);
    if (t.total !== input.expectedTotal) throw new CheckoutError("Un prix a changé depuis l'affichage de la page. Vérifiez le nouveau total avant de payer.");
    const [order] = await tx.insert(orders).values({
      number: orderNumber(), accessToken: token(), userId: input.userId, cartId: input.cartId, email: input.email, address: input.address,
      subtotalCents: t.subtotal, discountCents: t.discount, shippingCents: t.shipping ?? 0, totalCents: t.total,
      promoCode: promo?.code ?? null, shippingName: rate.name, livemode: STRIPE_LIVE,
    }).returning();
    const items = await tx.insert(orderItems).values(rows.map((r) => ({
      orderId: order!.id, variantId: r.v.id, productSlug: r.p.slug, name: r.p.name, variantLabel: r.v.label, sku: r.v.sku, unitCents: r.v.priceCents, quantity: r.quantity,
    }))).returning();
    return { order: order!, items };
  });
}

export async function openPayment(order: Order, items: { name: string; variantLabel: string; unitCents: number; quantity: number }[]) {
  const s = stripe();
  const coupon = order.discountCents ? await s.coupons.create({ amount_off: order.discountCents, currency: order.currency, duration: "once", max_redemptions: 1, name: `Code ${order.promoCode}`.slice(0, 40) }, { idempotencyKey: `coupon-${order.id}` }) : null;
  const session = await s.checkout.sessions.create({
    mode: "payment", locale: "fr", customer_email: order.email, client_reference_id: order.id,
    metadata: { order_id: order.id, order_number: order.number }, payment_intent_data: { metadata: { order_id: order.id, order_number: order.number } },
    line_items: items.map((i) => ({ quantity: i.quantity, price_data: { currency: order.currency, unit_amount: i.unitCents, product_data: { name: `MAISON ATLAS ${i.name}, ${i.variantLabel}` } } })),
    ...(coupon && { discounts: [{ coupon: coupon.id }] }),
    shipping_options: [{ shipping_rate_data: { type: "fixed_amount", display_name: order.shippingName, fixed_amount: { amount: order.shippingCents, currency: order.currency } } }],
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    success_url: orderUrl(order), cancel_url: `${SITE_URL}/paiement?annule=1`,
  }, { idempotencyKey: `session-${order.id}` });
  await db.update(orders).set({ stripeSessionId: session.id }).where(eq(orders.id, order.id));
  if (!session.url) throw new Error("Stripe n'a pas renvoyé d'adresse de paiement.");
  return session.url;
}

async function moveStock(tx: Tx, orderId: string, sign: 1 | -1) {
  const its = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(orderItems.variantId);
  for (const i of its) if (i.variantId) await tx.update(variants).set({ stock: sql`greatest(0, ${variants.stock} + ${sign * i.quantity})` }).where(eq(variants.id, i.variantId));
}

/** Libère stock et code promo d'une commande jamais payée. Sans effet si elle a déjà été traitée. */
export async function releaseOrder(id: string) {
  return db.transaction(async (tx) => {
    const [o] = await tx.update(orders).set({ status: "cancelled", stockHeld: false }).where(and(eq(orders.id, id), eq(orders.status, "pending"))).returning();
    if (!o) return false;
    await moveStock(tx, id, 1);
    if (o.promoCode) await tx.update(promoCodes).set({ uses: sql`greatest(0, ${promoCodes.uses} - 1)` }).where(eq(promoCodes.code, o.promoCode));
    return true;
  });
}

/** Passe la commande à « payée ». Idempotent : webhook, retour client et tâche planifiée peuvent tous l'appeler. */
export async function confirmPayment(session: Stripe.Checkout.Session) {
  const id = session.metadata?.order_id;
  if (!id || !["paid", "no_payment_required"].includes(session.payment_status)) return false;
  const done = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(eq(orders.id, id)).for("update");
    if (!o || o.stripeSessionId !== session.id || !["pending", "cancelled"].includes(o.status)) return null;
    const notes: string[] = [];
    if (session.amount_total !== null && session.amount_total !== o.totalCents) notes.push(`Montant Stripe (${session.amount_total}) différent du total attendu (${o.totalCents}).`);
    if (!o.stockHeld) { await moveStock(tx, id, -1); notes.push("Payée après annulation automatique : vérifier le stock."); }
    const pi = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
    const [paid] = await tx.update(orders).set({ status: "paid", stockHeld: true, paidAt: new Date(), stripePaymentIntent: pi, livemode: session.livemode, note: notes.join(" ") || o.note }).where(eq(orders.id, id)).returning();
    if (o.cartId) { await tx.delete(cartItems).where(eq(cartItems.cartId, o.cartId)); await tx.update(carts).set({ promoCode: null }).where(eq(carts.id, o.cartId)); }
    return paid!;
  });
  if (!done) return false;
  await orderPaidMail(done, await db.select().from(orderItems).where(eq(orderItems.orderId, id)));
  return true;
}

export async function markRefunded(paymentIntent: string, full: boolean, amount: number) {
  const [o] = await db.select().from(orders).where(eq(orders.stripePaymentIntent, paymentIntent));
  if (!o || o.status === "refunded") return;
  await db.update(orders).set(full ? { status: "refunded" } : { note: `${o.note ? `${o.note} ` : ""}Remboursement partiel : ${(amount / 100).toFixed(2)} €.` }).where(eq(orders.id, o.id));
}
export async function restock(id: string) {
  await db.transaction(async (tx) => {
    const [o] = await tx.update(orders).set({ stockHeld: false }).where(and(eq(orders.id, id), eq(orders.stockHeld, true))).returning();
    if (o) await moveStock(tx, id, 1);
  });
}

/** Interroge Stripe : utile si le webhook tarde ou a échoué. */
export async function syncOrder(o: Pick<Order, "id" | "stripeSessionId" | "status">) {
  if (o.status !== "pending" || !o.stripeSessionId) return;
  const s = await stripe().checkout.sessions.retrieve(o.stripeSessionId);
  if (s.payment_status !== "unpaid") await confirmPayment(s);
  else if (s.status === "expired") await releaseOrder(o.id);
}
export async function reconcile() {
  const stale = await db.select().from(orders).where(and(eq(orders.status, "pending"), lt(orders.createdAt, new Date(Date.now() - 40 * 60_000)))).limit(100);
  let failed = 0;
  for (const o of stale) {
    try { if (o.stripeSessionId) await syncOrder(o); else await releaseOrder(o.id); } catch { failed++; }
  }
  const after = stale.length ? await db.select({ id: orders.id }).from(orders).where(and(inArray(orders.id, stale.map((s) => s.id)), eq(orders.status, "pending"))) : [];
  // Rien n'est gardé plus longtemps que nécessaire.
  const now = new Date();
  await Promise.all([db.delete(rateLimits).where(lt(rateLimits.resetAt, now)), db.delete(sessions).where(lt(sessions.expiresAt, now)), db.delete(passwordResets).where(lt(passwordResets.expiresAt, now)), db.delete(carts).where(lt(carts.updatedAt, new Date(now.getTime() - 60 * 864e5)))]);
  return { checked: stale.length, stillPending: after.length, failed };
}
