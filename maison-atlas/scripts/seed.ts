import "./env.ts";
import { db, articles, products, shippingRates, variants } from "../src/db/index.ts";
import { ARTICLES, FORMATS, PRODUCTS, SHIPPING } from "./seed-data.ts";
// Rejouable : n'écrase jamais ce qui a été modifié dans l'administration.
for (const [i, p] of PRODUCTS.entries()) {
  const [row] = await db.insert(products).values({ ...p, position: i + 1, seoTitle: `${p.name.toUpperCase()} ${p.ref}, parfum unisexe` }).onConflictDoNothing().returning();
  if (row) await db.insert(variants).values(FORMATS.map((f) => ({ ...f, productId: row.id, sku: `MA-${p.ref}-${f.volumeMl}` })));
}
if (!(await db.select().from(shippingRates)).length) await db.insert(shippingRates).values(SHIPPING);
const day = 86_400_000;
for (const [i, a] of ARTICLES.entries()) await db.insert(articles).values({ ...a, status: "published", publishedAt: new Date(Date.now() - i * 9 * day) }).onConflictDoNothing();
console.log("Catalogue, livraison et Journal initialisés. Prix, stocks et tarifs de livraison sont PROVISOIRES.");
process.exit(0);
