import "server-only";
import { cookies } from "next/headers";
import { and, asc, eq } from "drizzle-orm";
import { cartItems, carts, db, products, promoCodes, shippingRates, variants } from "@/db";
import { cookieBase } from "./auth";
import { promoError, totals } from "./money";

const COOKIE = "atlas_cart";
const UUID = /^[0-9a-f-]{36}$/;
export const cartId = async () => { const v = (await cookies()).get(COOKIE)?.value; return v && UUID.test(v) ? v : null; };
export async function ensureCart() {
  const id = await cartId();
  if (id) { const [c] = await db.select({ id: carts.id }).from(carts).where(eq(carts.id, id)); if (c) return c.id; }
  const [c] = await db.insert(carts).values({}).returning({ id: carts.id });
  (await cookies()).set(COOKIE, c!.id, { ...cookieBase, maxAge: 60 * 60 * 24 * 60 });
  return c!.id;
}

export async function loadCart(country?: string) {
  const id = await cartId();
  const rows = !id ? [] : await db.select({
    variantId: variants.id, quantity: cartItems.quantity, unitCents: variants.priceCents, stock: variants.stock, label: variants.label, sku: variants.sku,
    active: variants.active, slug: products.slug, name: products.name, ref: products.ref, published: products.status,
  }).from(cartItems).innerJoin(variants, eq(variants.id, cartItems.variantId)).innerJoin(products, eq(products.id, variants.productId))
    .where(eq(cartItems.cartId, id)).orderBy(asc(products.position), asc(variants.volumeMl));
  const items = rows.map(({ active, published, ...r }) => ({ ...r, stock: active && published === "published" ? r.stock : 0 }));
  const [c] = id ? await db.select().from(carts).where(eq(carts.id, id)) : [];
  const promo = c?.promoCode ? (await db.select().from(promoCodes).where(eq(promoCodes.code, c.promoCode)))[0] ?? null : null;
  const rates = await db.select().from(shippingRates).where(eq(shippingRates.active, true)).orderBy(asc(shippingRates.position));
  const rate = country ? rates.find((r) => r.countries.includes(country)) ?? null : null;
  const t = totals(items, promo, rate);
  return {
    items, count: items.reduce((s, i) => s + i.quantity, 0), promoCode: c?.promoCode ?? null,
    promoError: c?.promoCode ? promoError(promo, t.subtotal) : null, freeShipping: promo?.type === "shipping" && !promoError(promo, t.subtotal),
    ...t, rate: rate && { id: rate.id, name: rate.name, delay: rate.delay }, rates: rates.map(({ id, name, countries, priceCents, freeFromCents, delay }) => ({ id, name, countries, priceCents, freeFromCents, delay })),
  };
}
export type Cart = Awaited<ReturnType<typeof loadCart>>;
export const removeFromCart = (id: string, variantId: number) => db.delete(cartItems).where(and(eq(cartItems.cartId, id), eq(cartItems.variantId, variantId)));
