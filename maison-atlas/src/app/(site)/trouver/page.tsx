import type { Metadata } from "next";
import Link from "next/link";
import { Finder } from "@/components/finder";
import { toActor } from "@/lib/actor";
import { listProducts } from "@/lib/catalog";
import { RENDERED } from "@/lib/worlds";

export const revalidate = 3600;
export const metadata: Metadata = { title: "Trouver mon parfum", description: "Trois questions, une heure, une matière : découvrez laquelle des six fragrances unisexes MAISON ATLAS vous ressemble.", alternates: { canonical: "/trouver" } };
export default async function Trouver() {
  const list = (await listProducts()).filter((p) => RENDERED.includes(p.slug)).map((p) => { const v = p.variants.find((x) => x.stock > 0); return { ...toActor(p), variant: v ? { id: v.id, label: v.label, priceCents: v.priceCents } : null }; });
  if (!list.length) return <div className="wrap grid min-h-[70svh] content-center gap-5"><h1 className="text-4xl">Trouver mon parfum</h1><p><Link href="/collection" className="link">Voir la collection</Link></p></div>;
  return <Finder list={list} />;
}
