import type { MetadataRoute } from "next";
import { listArticles, listProducts } from "@/lib/catalog";
import { SITE_URL } from "@/lib/env";
import { LEGAL } from "@/lib/legal";
export const revalidate = 3600;
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [ps, as] = await Promise.all([listProducts(), listArticles()]);
  return [...["", "/collection", "/trouver", "/histoire", "/journal", "/faq", "/contact", "/credits", "/retractation", ...Object.keys(LEGAL).map((l) => `/${l}`)].map((u) => ({ url: `${SITE_URL}${u}` })),
    ...ps.map((p) => ({ url: `${SITE_URL}/parfums/${p.slug}`, lastModified: p.updatedAt, images: [`${SITE_URL}${p.imageCampaign}`] })), ...as.map((a) => ({ url: `${SITE_URL}/journal/${a.slug}`, lastModified: a.updatedAt }))];
}
