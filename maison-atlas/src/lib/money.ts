import type { Promo, ShippingRate } from "@/db/schema";

const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const euro = (cents: number) => eur.format(cents / 100).replace(/,(\d)(?!\d)/, (_, d: string) => `,${d}0`);

export type Line = { unitCents: number; quantity: number };
export type PromoLike = Pick<Promo, "type" | "value" | "minSubtotalCents" | "startsAt" | "endsAt" | "maxUses" | "uses" | "active">;
export type RateLike = Pick<ShippingRate, "priceCents" | "freeFromCents">;

/** null = utilisable ; sinon le motif de refus à afficher. */
export function promoError(p: PromoLike | null | undefined, subtotal: number, now = new Date()): string | null {
  if (!p || !p.active) return "Ce code n'est pas valable.";
  if (p.startsAt && p.startsAt > now) return "Ce code n'est pas encore actif.";
  if (p.endsAt && p.endsAt < now) return "Ce code a expiré.";
  if (p.maxUses !== null && p.uses >= p.maxUses) return "Ce code a déjà été utilisé le nombre de fois prévu.";
  if (subtotal < p.minSubtotalCents) return `Ce code s'applique à partir de ${euro(p.minSubtotalCents)} d'achat.`;
  return null;
}

export function totals(lines: Line[], promo: PromoLike | null, rate: RateLike | null, now = new Date()) {
  const subtotal = lines.reduce((s, l) => s + l.unitCents * l.quantity, 0);
  const ok = promo && !promoError(promo, subtotal, now) ? promo : null;
  const discount = !ok ? 0 : ok.type === "percent" ? Math.round((subtotal * Math.min(ok.value, 100)) / 100) : ok.type === "fixed" ? Math.min(ok.value, subtotal) : 0;
  const net = subtotal - discount;
  const shipping = !rate ? null : ok?.type === "shipping" || (rate.freeFromCents !== null && net >= rate.freeFromCents) ? 0 : rate.priceCents;
  return { subtotal, discount, shipping, total: net + (shipping ?? 0) };
}
