import type Stripe from "stripe";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, stripeEvents } from "@/db";
import { confirmPayment, markRefunded, releaseOrder } from "@/lib/orders";
import { stripe } from "@/lib/stripe";
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET, sig = req.headers.get("stripe-signature");
  if (!secret || !sig) return new Response("Non configuré", { status: 400 });
  let e: Stripe.Event;
  try { e = await stripe().webhooks.constructEventAsync(await req.text(), sig, secret); } catch { return new Response("Signature invalide", { status: 400 }); }
  if ((await db.select().from(stripeEvents).where(eq(stripeEvents.id, e.id))).length) return Response.json({ received: true, duplicate: true });
  switch (e.type) {
    case "checkout.session.completed": case "checkout.session.async_payment_succeeded": await confirmPayment(e.data.object); break;
    case "checkout.session.expired": case "checkout.session.async_payment_failed": if (e.data.object.metadata?.order_id) await releaseOrder(e.data.object.metadata.order_id); break;
    case "charge.refunded": { const c = e.data.object, pi = typeof c.payment_intent === "string" ? c.payment_intent : c.payment_intent?.id; if (pi) await markRefunded(pi, c.refunded, c.amount_refunded); break; }
  }
  revalidatePath("/parfums/[slug]", "page");
  await db.insert(stripeEvents).values({ id: e.id, type: e.type }).onConflictDoNothing(); // après traitement : une erreur laisse Stripe réessayer
  return Response.json({ received: true });
}
