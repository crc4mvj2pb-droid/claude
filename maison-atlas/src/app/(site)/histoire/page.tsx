import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Rise, ScrollPhoto } from "@/components/reveal";
import { listProducts } from "@/lib/catalog";
export const revalidate = 3600;
export const metadata: Metadata = { title: "Notre histoire", description: "Capturer les sensations du monde et les transformer en fragrances : l'idée dont est née MAISON ATLAS.", alternates: { canonical: "/histoire" } };
export default async function Histoire() {
  const ps = await listProducts();
  return (<>
    <section className="wrap grid min-h-[92svh] content-end pt-[18vh] pb-[9vh]"><h1 className="max-w-[13ch] text-[clamp(3rem,9vw,10rem)] leading-[0.93] font-[200]">Certains lieux ne nous quittent jamais vraiment.</h1></section>
    <ScrollPhoto src="/images/paris-moment.jpg" alt="La Seine la nuit, quais éclairés" kind="reflet" sizes="100vw" quality={82} frame="h-[88svh]" />
    <section className="wrap grid gap-[16vh] py-[22vh]">
      <Rise as="p" className="max-w-[24ch] text-[clamp(1.9rem,3.6vw,3.8rem)] leading-tight font-[230] md:ml-[16vw]">Une lumière, une odeur, une température ou un instant particulier peuvent nous transporter ailleurs.</Rise>
      <div className="grid items-center gap-x-[6vw] gap-y-12 md:grid-cols-[1fr_1.2fr]">
        <ScrollPhoto src="/images/rome-moment.jpg" alt="Villa ocre et jardin italien" kind="feuillage" sizes="(max-width: 768px) 92vw, 42vw" frame="aspect-[3/4]" />
        <Rise as="p" className="max-w-[26ch] text-[clamp(1.6rem,2.7vw,2.8rem)] leading-snug font-light">MAISON ATLAS est née de cette idée : capturer les sensations du monde et les transformer en fragrances.</Rise>
      </div>
      <div className="grid gap-[7vh] text-[clamp(2.3rem,6.4vw,7rem)] leading-[0.98] font-[210]">
        <Rise as="p">Chaque parfum est une destination.</Rise><Rise as="p" className="md:ml-[9vw]">Chaque destination possède son propre moment.</Rise><Rise as="p" className="md:ml-[18vw]">Chaque moment possède sa propre identité.</Rise>
      </div>
    </section>
    <section aria-label="Six moments" className="grid grid-cols-2 md:grid-cols-6">{ps.map((p) => (
      <Link key={p.slug} href={`/parfums/${p.slug}`} className="group relative block aspect-[3/5] overflow-hidden text-ivory outline-offset-[-6px]">
        <Image src={p.imageCampaign} alt="" fill sizes="(max-width: 768px) 50vw, 17vw" className="object-cover transition-transform duration-[1800ms] ease-atlas group-hover:scale-105" /><span className="absolute inset-0 bg-gradient-to-t from-black/65 to-transparent to-50%" />
        <span className="absolute inset-x-4 bottom-4"><span className="num block text-2xl font-light">{p.time}</span>{p.name}</span>
      </Link>))}</section>
  </>);
}
