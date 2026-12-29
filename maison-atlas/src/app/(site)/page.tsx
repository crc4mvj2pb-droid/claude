import Image from "next/image";
import Link from "next/link";
import { Destinations } from "@/components/destinations";
import { HeroHeures } from "@/components/hero-heures";
import { Newsletter } from "@/components/newsletter";
import { Rise } from "@/components/reveal";
import { toActor } from "@/lib/actor";
import { listProducts } from "@/lib/catalog";
import { SITE_URL } from "@/lib/env";
import { getSettings } from "@/lib/settings";
import { QUESTIONS } from "@/lib/trouver";
import { RENDERED } from "@/lib/worlds";

export const revalidate = 3600;

export default async function Home() {
  const [ps, { home }] = await Promise.all([listProducts(), getSettings()]);
  const rendered = ps.filter((p) => RENDERED.includes(p.slug));
  const by = (s: string) => rendered.find((p) => p.slug === s);
  const big = [by("mexico"), by("tokyo"), by("paris")].filter((p) => p !== undefined);
  const layout = ["md:col-span-7", "md:col-span-4 md:col-start-9 md:mt-[34vh]", "md:col-span-6 md:col-start-3 md:-mt-[8vh]"];
  return (<>
    {rendered.length > 0 && <HeroHeures heures={rendered.map(({ slug, name, time, place }) => ({ slug, name, time, place }))} slogan={home.slogan} cta={home.cta} />}
    <section className="wrap grid gap-x-[6vw] gap-y-8 py-[22vh] md:grid-cols-[1.35fr_1fr] md:items-end">
      <Rise as="h2" className="max-w-[12ch] text-[clamp(2.7rem,6.6vw,7rem)] leading-[0.98] font-[210]">{home.conceptTitle}</Rise>
      <Rise as="p" delay={0.15} className="max-w-[36ch] text-xl leading-relaxed font-light">{home.conceptText}</Rise>
    </section>
    {rendered.length > 0 && <Destinations actors={rendered.map(toActor)} />}
    <section className="wrap grid gap-y-16 py-[24vh] md:grid-cols-12">
      <Rise as="h2" className="text-[clamp(2.3rem,5vw,5.4rem)] leading-[1.02] font-[210] md:col-span-9">{home.philosophyTitle}</Rise>
      <Rise className="grid gap-6 text-xl leading-relaxed font-light md:col-span-5 md:col-start-7">{home.philosophyText.split(/\n{2,}/).map((t) => <p key={t}>{t}</p>)}<p><Link href="/histoire" className="link">Notre histoire</Link></p></Rise>
    </section>
    {rendered.length > 0 && <section aria-labelledby="trouver" className="wrap grid gap-x-[6vw] gap-y-10 pb-[22vh] md:grid-cols-[1fr_1.2fr] md:items-end">
      <Rise className="grid gap-5"><h2 id="trouver" className="max-w-[11ch] text-[clamp(2.7rem,6.6vw,7rem)] leading-[0.98] font-[210]">{QUESTIONS[0]!.title}</h2><p className="max-w-[34ch] text-xl font-light">Répondez, deux autres questions suivent. Au bout, un seul flacon.</p></Rise>
      <ul>{QUESTIONS[0]!.choices.map((c) => <li key={c.id} className="border-b border-line first:border-t"><Link href={`/trouver?heure=${c.id}`} className="block py-4 text-[clamp(1.6rem,2.8vw,2.8rem)] leading-tight font-[250] transition-[padding] duration-500 ease-atlas hover:pl-5 focus-visible:pl-5">{c.label}</Link></li>)}</ul>
    </section>}
    <section aria-label="Les flacons" className="wrap grid gap-y-16 pb-[20vh] md:grid-cols-12">
      {big.map((p, i) => (
        <Rise key={p.slug} className={layout[i]}>
          <Link href={`/parfums/${p.slug}`} className="group block">
            <div className="aspect-[4/5] overflow-hidden"><Image src={p.imageCampaign} alt={`Flacon ${p.name} de MAISON ATLAS, ${p.place}`} width={1152} height={1440} sizes="(max-width: 768px) 92vw, 54vw" quality={82} className="h-full w-full object-cover transition-transform duration-[2200ms] ease-atlas group-hover:scale-[1.045]" /></div>
            <p className="mt-4 flex items-baseline justify-between"><span className="text-2xl uppercase">{p.name}</span><span className="num">{p.time}</span></p>
          </Link>
        </Rise>
      ))}
    </section>
    <section className="wrap grid gap-10 border-t border-line py-[16vh] md:grid-cols-2 md:items-end">
      <div className="grid gap-5"><h2 className="max-w-[14ch] text-[clamp(2.1rem,4vw,4.2rem)] font-[220]">{home.newsletterTitle}</h2><p className="max-w-[36ch] text-muted">{home.newsletterText}</p></div>
      <Newsletter />
    </section>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", name: "MAISON ATLAS", url: SITE_URL, slogan: home.slogan }).replace(/</g, "\\u003c") }} />
  </>);
}
