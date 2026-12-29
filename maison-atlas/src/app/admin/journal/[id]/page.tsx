import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { deleteArticle, saveArticle } from "@/actions/admin";
import { Head, Sec } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { articles, db, products } from "@/db";
import { requirePermission } from "@/lib/auth";
import { CATEGORIES } from "@/lib/journal";
import { markdown } from "@/lib/markdown";
import { imageOptions } from "@/lib/media";
export const metadata = { title: "Article" };
export default async function Article({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("content"); const { id } = await params, fresh = id === "nouveau";
  const [a] = fresh || !/^\d{1,9}$/.test(id) ? [] : await db.select().from(articles).where(eq(articles.id, Number(id))); if (!a && !fresh) notFound();
  const [ps, imgs] = await Promise.all([db.select().from(products).orderBy(asc(products.position)), imageOptions()]);
  return (<><Head title={a?.title ?? "Nouvel article"}>{a?.status === "published" && <Link className="link" href={`/journal/${a.slug}`}>Voir l'article</Link>}</Head><datalist id="images">{imgs.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</datalist>
    <div className="max-w-4xl"><ActionForm action={saveArticle} submit="Enregistrer" hidden={{ id: a ? String(a.id) : "" }} fields={[{ name: "title", label: "Titre", required: true, defaultValue: a?.title }, { name: "status", label: "État", required: true, half: true, defaultValue: a?.status ?? "draft", options: [["draft", "Brouillon"], ["published", "Publié"]] }, { name: "category", label: "Catégorie", required: true, half: true, defaultValue: a?.category ?? CATEGORIES[0], options: CATEGORIES.map((c) => [c, c]) }, { name: "slug", label: "Adresse de la page", half: true, defaultValue: a?.slug, hint: "Créée d'après le titre si le champ est vide." }, { name: "productSlug", label: "Parfum associé", half: true, defaultValue: a?.productSlug ?? "", options: [["", "Aucun"], ...ps.map((p): [string, string] => [p.slug, p.name])] }, { name: "excerpt", label: "Chapeau", required: true, rows: 3, defaultValue: a?.excerpt }, { name: "cover", label: "Image", required: true, half: true, list: "images", preview: true, defaultValue: a?.cover }, { name: "coverAlt", label: "Description de l'image", required: true, half: true, defaultValue: a?.coverAlt }, { name: "body", label: "Texte", required: true, rows: 22, defaultValue: a?.body, hint: "Mise en forme : ## Intertitre, **gras**, *italique*, > citation, [lien](https://…), ![description](/media/…)." }]} /></div>
    {a && <><Sec title="Aperçu" intro="Version enregistrée."><div className="prose-atlas" dangerouslySetInnerHTML={{ __html: markdown(a.body) }} /></Sec><Sec title="Supprimer"><ActionForm action={deleteArticle} submit="Supprimer l'article" quiet hidden={{ id: String(a.id) }} fields={[{ name: "sure", label: "Je confirme la suppression définitive de cet article.", type: "checkbox" }]} /></Sec></>}</>);
}
