import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { saveProduct, saveVariant } from "@/actions/admin";
import { Head, Sec } from "@/components/admin";
import { ActionForm, type FieldDef } from "@/components/form";
import { db, products, variants } from "@/db";
import { requirePermission } from "@/lib/auth";
import { imageOptions } from "@/lib/media";
export const metadata = { title: "Parfum" };
export default async function Parfum({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("catalog");
  const id = Number((await params).id), [p] = Number.isInteger(id) ? await db.select().from(products).where(eq(products.id, id)) : []; if (!p) notFound();
  const [vs, imgs] = await Promise.all([db.select().from(variants).where(eq(variants.productId, p.id)).orderBy(asc(variants.volumeMl)), imageOptions()]);
  type K = keyof typeof p;
  const t = (name: K, label: string, x: Partial<FieldDef> = {}): FieldDef => ({ name, label, required: true, defaultValue: Array.isArray(p[name]) ? (p[name] as string[]).join(name === "narrative" ? "\n\n" : "\n") : String(p[name] ?? ""), ...x });
  const h: Partial<FieldDef> = { half: true }, img: Partial<FieldDef> = { half: true, list: "images", preview: true };
  const vf = (v?: (typeof vs)[number]): FieldDef[] => [{ name: "label", label: "Format affiché", required: true, half: true, defaultValue: v?.label }, { name: "volumeMl", label: "Volume (ml)", required: true, half: true, inputMode: "numeric", defaultValue: v && String(v.volumeMl) }, { name: "sku", label: "Référence", required: true, half: true, defaultValue: v?.sku }, { name: "price", label: "Prix TTC (€)", required: true, half: true, inputMode: "decimal", defaultValue: v && String(v.priceCents / 100).replace(".", ",") }, { name: "stock", label: "Stock", required: true, half: true, inputMode: "numeric", defaultValue: v ? String(v.stock) : "0" }, { name: "active", label: "En vente", type: "checkbox", half: true, checked: v?.active ?? true }];
  return (<>
    <Head title={p.name}><Link href={p.status === "published" ? `/parfums/${p.slug}` : "/admin/parfums"} className="link">{p.status === "published" ? "Voir la fiche" : "Tous les parfums"}</Link></Head>
    <datalist id="images">{imgs.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</datalist>
    <section id="formats"><h2 className="mb-6 text-2xl">Formats, prix et stock</h2><div className="grid gap-10 xl:grid-cols-2">{vs.map((v) => <ActionForm key={v.id} action={saveVariant} submit="Enregistrer ce format" hidden={{ id: String(v.id), productId: String(p.id), was: String(v.stock) }} fields={vf(v)} className="border border-line p-6" />)}</div>
      <details className="mt-6"><summary className="link cursor-pointer list-none">Ajouter un format</summary><div className="mt-5 max-w-2xl"><ActionForm action={saveVariant} submit="Ajouter" quiet hidden={{ id: "", productId: String(p.id) }} fields={vf()} /></div></details></section>
    <Sec title="Fiche"><div className="max-w-4xl"><ActionForm action={saveProduct} submit="Enregistrer la fiche" hidden={{ id: String(p.id) }} fields={[
      t("status", "État", { half: true, options: [["published", "Publié"], ["draft", "Brouillon"]] }), t("position", "Ordre d'affichage", { half: true, inputMode: "numeric" }), t("name", "Nom", h), t("ref", "Numéro", h), t("place", "Lieu", h), t("time", "Heure", h), t("timezone", "Fuseau horaire", h), t("latitude", "Latitude", { half: true, required: false }), t("longitude", "Longitude", { half: true, required: false }),
      t("tagline", "Slogan"), t("atmosphere", "Atmosphère", { rows: 3 }), t("identity", "Identité", { rows: 3 }), t("narrative", "Récit", { rows: 9, hint: "Une ligne vide sépare les paragraphes." }),
      t("topNotes", "Notes de tête", { rows: 4, hint: "Une note par ligne." }), t("heartNotes", "Notes de cœur", { rows: 4 }), t("baseNotes", "Notes de fond", { rows: 4 }), t("signature", "Ingrédient signature"), t("signatureText", "Texte de l'ingrédient signature", { rows: 4 }),
      t("imagePlace", "Photo du lieu", { ...img, hint: "Choisissez dans la liste. Les images s'ajoutent dans la Médiathèque." }), t("imageMoment", "Photo du moment", img), t("imageDetail", "Photo de matière", img), t("imageCampaign", "Photo de campagne", img), t("imageAlt", "Description de la photo du lieu", { hint: "Lue par les lecteurs d'écran." }),
      t("seoTitle", "Titre pour les moteurs de recherche", { required: false }), t("seoDescription", "Description pour les moteurs de recherche", { required: false, rows: 2 })]} /></div></Sec>
  </>);
}
