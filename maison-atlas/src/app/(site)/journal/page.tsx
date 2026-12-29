import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { listArticles } from "@/lib/catalog";
export const revalidate = 3600;
export const metadata: Metadata = { title: "Journal", description: "Villes, matières premières, voyages : les histoires autour des parfums MAISON ATLAS.", alternates: { canonical: "/journal" } };
export default async function Journal() {
  const [first, ...rest] = await listArticles();
  return (
    <div className="wrap pt-[16vh] pb-[16vh]">
      <h1 className="text-[clamp(3rem,7.6vw,8rem)] leading-none font-[210]">Journal</h1>
      {!first && <p className="mt-10 text-xl">Les premiers articles arrivent bientôt.</p>}
      {first && <Link href={`/journal/${first.slug}`} className="group mt-[9vh] grid gap-8 md:grid-cols-[1.7fr_1fr] md:items-end">
        <div className="relative aspect-[3/2] overflow-hidden"><Image src={first.cover} alt={first.coverAlt} fill priority sizes="(max-width: 768px) 92vw, 60vw" quality={82} className="object-cover transition-transform duration-[2000ms] ease-atlas group-hover:scale-[1.035]" /></div>
        <div className="grid gap-4"><h2 className="text-[clamp(2.1rem,3.8vw,4rem)]">{first.title}</h2><p className="text-xl font-light">{first.excerpt}</p><p className="text-muted">{first.category}</p></div>
      </Link>}
      <ul className="mt-[14vh] grid gap-x-[4vw] gap-y-16 md:grid-cols-3">{rest.map((a, i) => (
        <li key={a.slug} className={["", "md:mt-[9vh]", "md:mt-[18vh]"][i % 3]}><Link href={`/journal/${a.slug}`} className="group grid gap-4">
          <div className="relative aspect-[4/5] overflow-hidden"><Image src={a.cover} alt={a.coverAlt} fill sizes="(max-width: 768px) 92vw, 30vw" className="object-cover transition-transform duration-[2000ms] ease-atlas group-hover:scale-[1.035]" /></div>
          <h2 className="text-3xl">{a.title}</h2><p>{a.excerpt}</p><p className="text-muted">{a.category}</p></Link></li>))}</ul>
    </div>);
}
