import type { MetadataRoute } from "next";
import { IS_PRODUCTION, SITE_URL } from "@/lib/env";
export default function robots(): MetadataRoute.Robots { return IS_PRODUCTION ? { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/compte", "/panier", "/paiement", "/commande", "/api"] }, sitemap: `${SITE_URL}/sitemap.xml` } : { rules: { userAgent: "*", disallow: "/" } }; }
