import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { articles, db, orEmpty, products, variants } from "@/db";

export const listProducts = cache(async () => {
  const ps = await orEmpty(() => db.select().from(products).where(eq(products.status, "published")).orderBy(asc(products.position)));
  const vs = ps.length ? await db.select().from(variants).where(and(eq(variants.active, true), inArray(variants.productId, ps.map((p) => p.id)))).orderBy(asc(variants.volumeMl)) : [];
  return ps.map((p) => ({ ...p, variants: vs.filter((v) => v.productId === p.id) }));
});
export type CatalogProduct = Awaited<ReturnType<typeof listProducts>>[number];
export const getProduct = cache(async (slug: string) => (await listProducts()).find((p) => p.slug === slug) ?? null);
export const listArticles = cache(() => orEmpty(() => db.select().from(articles).where(eq(articles.status, "published")).orderBy(desc(articles.publishedAt))));
export const getArticle = cache(async (slug: string) => (await listArticles()).find((a) => a.slug === slug) ?? null);
