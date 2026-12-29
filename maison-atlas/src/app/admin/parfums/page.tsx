import Link from "next/link";
import { asc } from "drizzle-orm";
import { createProduct } from "@/actions/admin";
import { Head, Sec, Table } from "@/components/admin";
import { ActionForm } from "@/components/form";
import { db, products, variants } from "@/db";
import { requirePermission } from "@/lib/auth";
import { euro } from "@/lib/money";
export const metadata = { title: "Parfums" };
export default async function Parfums() {
  await requirePermission("catalog");
  const [ps, vs] = await Promise.all([db.select().from(products).orderBy(asc(products.position)), db.select().from(variants).orderBy(asc(variants.volumeMl))]);
  return (<><Head title="Parfums et stocks" />
    <Table head={["N°", "Parfum", "Lieu et heure", "Formats", "État"]} empty="Aucun parfum." rows={ps.map((p) => ({ key: p.id, cells: [p.ref, <Link key="l" href={`/admin/parfums/${p.id}`} className="underline underline-offset-4">{p.name}</Link>, `${p.place}, ${p.time}`, <span key="v">{vs.filter((v) => v.productId === p.id).map((v) => <span key={v.id} className="block">{v.label}, {euro(v.priceCents)}, {v.stock} en stock{v.active ? "" : " (retiré)"}</span>)}</span>, p.status === "published" ? "Publié" : "Brouillon"] }))} />
    <Sec title="Nouveau parfum" intro="Le parfum est créé en brouillon. Il pourra être publié une fois son flacon rendu (docs/STUDIO.md)."><div className="max-w-xl"><ActionForm action={createProduct} submit="Créer le brouillon" quiet fields={[{ name: "name", label: "Nom", required: true, half: true }, { name: "ref", label: "Numéro", required: true, half: true, hint: "Par exemple 007." }]} /></div></Sec></>);
}
