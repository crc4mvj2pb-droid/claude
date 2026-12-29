"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { cartItems, carts, db, orders, products, promoCodes, variants } from "@/db";
import { currentUser } from "@/lib/auth";
import { cartId, ensureCart, loadCart, removeFromCart } from "@/lib/cart";
import { checkoutSchema, parse, type FormState } from "@/lib/forms";
import { promoError } from "@/lib/money";
import { CheckoutError, createOrder, openPayment, releaseOrder, syncOrder } from "@/lib/orders";
import { allow, TOO_MANY } from "@/lib/security";
import { getSettings } from "@/lib/settings";
import { paymentState, stripe } from "@/lib/stripe";

const id = z.number().int().positive();
const qty = z.number().int().min(0).max(10);

export async function getCart() { return loadCart(); }

export async function addToCart(variantId: number, quantity: number) {
  if (!id.safeParse(variantId).success || !qty.safeParse(quantity).success || quantity < 1) return { error: "Demande non valide." };
  const [v] = await db.select({ stock: variants.stock, active: variants.active, status: products.status }).from(variants).innerJoin(products, eq(products.id, variants.productId)).where(eq(variants.id, variantId));
  if (!v?.active || v.status !== "published" || v.stock < 1) return { error: "Ce format est épuisé." };
  const cart = await ensureCart();
  const max = Math.min(10, v.stock);
  const [cur] = await db.select().from(cartItems).where(and(eq(cartItems.cartId, cart), eq(cartItems.variantId, variantId)));
  const want = (cur?.quantity ?? 0) + quantity;
  await db.insert(cartItems).values({ cartId: cart, variantId, quantity: Math.min(want, max) })
    .onConflictDoUpdate({ target: [cartItems.cartId, cartItems.variantId], set: { quantity: sql`least(${cartItems.quantity} + ${quantity}, ${max})` } });
  return { cart: await loadCart(), notice: want > max ? `Quantité limitée à ${max} pour ce format.` : undefined };
}

export async function setQuantity(variantId: number, quantity: number) {
  const cart = await cartId();
  if (!cart || !id.safeParse(variantId).success || !qty.safeParse(quantity).success) return { cart: await loadCart() };
  if (quantity === 0) await removeFromCart(cart, variantId);
  else {
    const [v] = await db.select({ stock: variants.stock }).from(variants).where(eq(variants.id, variantId));
    const n = Math.min(quantity, v?.stock ?? 0);
    if (n < 1) await removeFromCart(cart, variantId);
    else await db.update(cartItems).set({ quantity: n }).where(and(eq(cartItems.cartId, cart), eq(cartItems.variantId, variantId)));
  }
  return { cart: await loadCart() };
}

export async function applyPromo(code: string) {
  const cart = await cartId();
  if (!cart) return { cart: await loadCart(), error: "Votre panier est vide." };
  if (!code) { await db.update(carts).set({ promoCode: null }).where(eq(carts.id, cart)); return { cart: await loadCart() }; }
  if (!(await allow("promo", 20, 600))) return { cart: await loadCart(), error: TOO_MANY };
  const c = String(code).trim().toUpperCase().slice(0, 40);
  const [p] = await db.select().from(promoCodes).where(eq(promoCodes.code, c));
  const err = promoError(p, (await loadCart()).subtotal);
  if (err) return { cart: await loadCart(), error: err };
  await db.update(carts).set({ promoCode: c }).where(eq(carts.id, cart));
  return { cart: await loadCart() };
}

export async function quote(country: string) { return loadCart(String(country).slice(0, 2)); }

export async function startCheckout(_: FormState, fd: FormData): Promise<FormState> {
  const p = parse(checkoutSchema, fd);
  if (p.state) return p.state;
  const values = Object.fromEntries([...fd.entries()].filter((e): e is [string, string] => typeof e[1] === "string" && !e[0].startsWith("$")));
  const fail = (message: string): FormState => ({ ok: false, message, values });
  if (!(await allow("checkout", 12, 900))) return fail(TOO_MANY);
  const pay = paymentState(await getSettings());
  if (pay.mode === "off") return fail(`${pay.reason} Votre panier est conservé, rien n'a été commandé.`);
  const cart = await cartId();
  if (!cart) return fail("Votre panier est vide.");

  // Une tentative précédente retient peut-être encore du stock pour ce panier : on la clôt d'abord.
  for (const o of await db.select().from(orders).where(and(eq(orders.cartId, cart), eq(orders.status, "pending")))) {
    try {
      if (o.stripeSessionId) await stripe().checkout.sessions.expire(o.stripeSessionId);
      await releaseOrder(o.id);
    } catch { await syncOrder(o).catch(() => {}); }
  }

  const { email, terms: _t, total, ...address } = p.data;
  let url: string;
  try {
    const { order, items } = await createOrder({ cartId: cart, email, userId: (await currentUser())?.id ?? null, address, expectedTotal: total });
    try { url = await openPayment(order, items); }
    catch (e) {
      console.error("Ouverture du paiement impossible", e instanceof Error ? e.message : e);
      await releaseOrder(order.id);
      return fail("Le service de paiement ne répond pas. Rien n'a été débité : réessayez dans un instant.");
    }
  } catch (e) {
    if (e instanceof CheckoutError) return fail(e.message);
    throw e;
  }
  revalidatePath("/parfums/[slug]", "page"); // le stock affiché suit la réservation
  redirect(url);
}
