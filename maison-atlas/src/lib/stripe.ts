import "server-only";
import Stripe from "stripe";
import { IS_PRODUCTION, STRIPE_KEY, STRIPE_LIVE } from "./env";
import { launchBlockers } from "./settings";
import type { SettingsMap } from "./settings-shape";

let client: Stripe | null = null;
export function stripe() {
  if (!STRIPE_KEY) throw new Error("STRIPE_SECRET_KEY n'est pas défini.");
  if (client) return client;
  // STRIPE_API_BASE ne sert qu'aux tests automatisés ; ignoré en production.
  const base = !IS_PRODUCTION && process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null;
  return (client = new Stripe(STRIPE_KEY, { maxNetworkRetries: 2, timeout: 15000, ...(base && { host: base.hostname, port: Number(base.port), protocol: base.protocol.replace(":", "") as "http" }) }));
}

export type PaymentState = { mode: "off" | "test" | "live"; reason?: string };
/** Encaissement réel uniquement si l'environnement ET le dossier de lancement sont complets. */
export function paymentState(s: SettingsMap): PaymentState {
  if (!STRIPE_KEY) return { mode: "off", reason: "Le paiement en ligne n'est pas encore activé." };
  if (!process.env.STRIPE_WEBHOOK_SECRET) return { mode: "off", reason: "Le paiement en ligne est en cours de configuration." };
  if (!STRIPE_LIVE) return { mode: "test" };
  if (!IS_PRODUCTION) return { mode: "off", reason: "Les paiements réels sont désactivés en préproduction." };
  if (launchBlockers(s).length) return { mode: "off", reason: "La boutique ouvrira prochainement." };
  return { mode: "live" };
}
