import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/env";
import { indexable } from "@/lib/settings";
export const revalidate = 3600;
export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!(await indexable())) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/compte", "/panier", "/paiement", "/commande", "/api"] }, sitemap: `${SITE_URL}/sitemap.xml` };
}
