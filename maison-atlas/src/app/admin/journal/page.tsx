import Link from "next/link";
import { desc } from "drizzle-orm";
import { Head, Table } from "@/components/admin";
import { articles, db } from "@/db";
import { requirePermission } from "@/lib/auth";
import { dateFr } from "@/lib/order-labels";
export const metadata = { title: "Journal" };
export default async function Journal() {
  await requirePermission("content"); const as = await db.select().from(articles).orderBy(desc(articles.updatedAt));
  return <><Head title="Journal"><Link href="/admin/journal/nouveau" className="btn">Écrire un article</Link></Head><Table head={["Titre", "Catégorie", "État", "Publication"]} empty="Aucun article." rows={as.map((a) => ({ key: a.id, cells: [<Link key="l" className="underline underline-offset-4" href={`/admin/journal/${a.id}`}>{a.title}</Link>, a.category, a.status === "published" ? "Publié" : "Brouillon", dateFr(a.publishedAt)] }))} /></>;
}
