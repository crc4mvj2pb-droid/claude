import type { Metadata } from "next";
import { CollectionGrid } from "@/components/collection-grid";
import { toActor } from "@/lib/actor";
import { listProducts } from "@/lib/catalog";
import { euro } from "@/lib/money";
import { RENDERED } from "@/lib/worlds";

export const revalidate = 3600;
export const metadata: Metadata = { title: "La collection", description: "Six parfums unisexes, six villes, six heures : Paris, London, Rome, Tokyo, Mexico, New York.", alternates: { canonical: "/collection" } };
export default async function Collection() {
  const ps = (await listProducts()).filter((p) => RENDERED.includes(p.slug));
  const from = Object.fromEntries(ps.filter((p) => p.variants.length).map((p) => [p.slug, `Dès ${euro(Math.min(...p.variants.map((v) => v.priceCents)))}`]));
  return (<>
    <div className="wrap flex flex-wrap items-end justify-between gap-6 pt-[17vh] pb-[7vh]"><h1 className="text-[clamp(3rem,7.6vw,8rem)] leading-[0.95] font-[210]">Six villes, six heures</h1><p className="max-w-[30ch] pb-2 text-xl font-light">Des fragrances unisexes. Approchez-vous d'un flacon pour voir d'où il vient.</p></div>
    <CollectionGrid actors={ps.map(toActor)} from={from} />
  </>);
}
