import assert from "node:assert/strict";
import { test } from "node:test";
import { euro, promoError, totals, type PromoLike } from "../../src/lib/money.ts";
import { hashPassword, verifyPassword } from "../../src/lib/password.ts";
import { can, isStaff } from "../../src/lib/permissions.ts";
import { QUESTIONS, rank } from "../../src/lib/trouver.ts";
import { slugify } from "../../src/lib/journal.ts";
const promo = (p: Partial<PromoLike> = {}): PromoLike => ({ type: "percent", value: 10, minSubtotalCents: 0, startsAt: null, endsAt: null, maxUses: null, uses: 0, active: true, ...p });
const L = [{ unitCents: 9500, quantity: 2 }], R = { priceCents: 690, freeFromCents: 15000 };
test("format des prix", () => { assert.match(euro(9500), /^95\s€$/); assert.match(euro(690), /^6,90\s€$/); assert.match(euro(1005), /^10,05\s€$/); });
test("livraison payante sous le seuil, offerte au-dessus, seuil évalué après remise", () => {
  assert.equal(totals([{ unitCents: 9500, quantity: 1 }], null, R).total, 10190);
  assert.deepEqual(totals(L, null, R), { subtotal: 19000, discount: 0, shipping: 0, total: 19000 });
  assert.equal(totals([{ unitCents: 15000, quantity: 1 }], promo(), R).shipping, 690);
});
test("remises : pourcentage, montant fixe plafonné, livraison offerte", () => {
  assert.equal(totals(L, promo(), R).discount, 1900);
  assert.equal(totals([{ unitCents: 500, quantity: 1 }], promo({ type: "fixed", value: 2000 }), R).total, 690);
  assert.equal(totals([{ unitCents: 9500, quantity: 1 }], promo({ type: "shipping", value: 0 }), R).total, 9500);
  assert.equal(totals([{ unitCents: 333, quantity: 1 }], promo({ value: 15 }), null).discount, 50);
});
test("codes refusés : absent, inactif, futur, expiré, épuisé, minimum", () => {
  const d = 864e5, now = Date.now();
  for (const p of [null, promo({ active: false }), promo({ startsAt: new Date(now + d) }), promo({ endsAt: new Date(now - d) }), promo({ maxUses: 2, uses: 2 }), promo({ minSubtotalCents: 20000 })]) { assert.ok(promoError(p, 19000)); assert.equal(totals(L, p, R).discount, 0); }
  assert.equal(promoError(promo({ minSubtotalCents: 19000 }), 19000), null);
});
test("mots de passe : sel unique, vérification, rejet des empreintes abîmées", async () => {
  const [a, b] = await Promise.all([hashPassword("une phrase secrète"), hashPassword("une phrase secrète")]);
  assert.notEqual(a, b); assert.ok(await verifyPassword("une phrase secrète", a)); assert.equal(await verifyPassword("autre", a), false); assert.equal(await verifyPassword("x", "abîmé"), false);
});
test("permissions par rôle", () => {
  assert.equal(isStaff("customer"), false); assert.ok(can("support", "orders")); assert.equal(can("support", "refund"), false); assert.equal(can("support", "catalog"), false);
  assert.ok(can("editor", "content")); assert.equal(can("editor", "orders"), false); assert.equal(can("editor", "customers"), false); assert.ok(can("admin", "team"));
});
test("adresses des articles", () => assert.equal(slugify("L'été à São Paulo : œuvre n° 1 !"), "l-ete-a-sao-paulo-oeuvre-n-1"));
test("trouver mon parfum : chaque ville peut être le résultat, la matière choisie pèse", () => {
  const V = ["paris", "london", "rome", "tokyo", "mexico", "new-york"], [a, b, c] = QUESTIONS, seen: Record<string, number> = {};
  for (const x of a!.choices) for (const y of b!.choices) for (const z of c!.choices) { const w = rank([x.id, y.id, z.id], V)[0]!.slug; seen[w] = (seen[w] ?? 0) + 1; }
  for (const v of V) assert.ok((seen[v] ?? 0) >= 10, `${v} : ${seen[v]}`);
  assert.equal(rank(["matin", "petale", "douceur"], V)[0]!.slug, "tokyo");
  assert.equal(rank(["matin", "petale", "douceur"], ["paris", "rome"])[0]!.slug, "rome");
});
