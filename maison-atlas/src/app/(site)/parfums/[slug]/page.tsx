import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { Buy } from "@/components/product/buy";
import { Clock } from "@/components/product/clock";
import { ProductHero } from "@/components/product/hero";
import { Moment } from "@/components/product/moment";
import { NextPerfume } from "@/components/product/next";
import { Notes } from "@/components/product/notes";
import { Viewer } from "@/components/viewer";
import { db, orEmpty, shippingRates } from "@/db";
import { toActor } from "@/lib/actor";
import { getProduct, listProducts } from "@/lib/catalog";
import { SITE_URL } from "@/lib/env";
import { euro } from "@/lib/money";
import { world } from "@/lib/worlds";

export const revalidate = 3600;
type Props = { params: Promise<{ slug: string }> };
export const generateStaticParams = async () => (await listProducts()).map((p) => ({ slug: p.slug }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  if (!p) return {};
  const title = p.seoTitle || `${p.name} ${p.ref}`, description = p.seoDescription || p.atmosphere;
  return { title, description, alternates: { canonical: `/parfums/${p.slug}` }, openGraph: { title, description, images: [{ url: p.imageCampaign, width: 1152, height: 1440 }] } };
}
export default async function Perfume({ params }: Props) {
  const { slug } = await params;
  const [p, all, rates] = await Promise.all([getProduct(slug), listProducts(), orEmpty(() => db.select().from(shippingRates).where(eq(shippingRates.active, true)).orderBy(asc(shippingRates.position)))]);
  if (!p) notFound();
  const w = world(p.slug), next = all[(all.findIndex((x) => x.slug === slug) + 1) % all.length]!;
  const price = p.variants.length ? `Dès ${euro(Math.min(...p.variants.map((v) => v.priceCents)))}` : "";
  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: `MAISON ATLAS ${p.name} ${p.ref}`, description: p.seoDescription || p.atmosphere, image: [`${SITE_URL}${p.imageCampaign}`], brand: { "@type": "Brand", name: "MAISON ATLAS" }, category: "Parfum unisexe",
    offers: p.variants.map((v) => ({ "@type": "Offer", sku: v.sku, name: v.label, price: (v.priceCents / 100).toFixed(2), priceCurrency: "EUR", availability: `https://schema.org/${v.stock > 0 ? "InStock" : "OutOfStock"}`, url: `${SITE_URL}/parfums/${p.slug}` })),
  };
  return (<>
    {/* L'atmosphère du parfum gagne toute la page, en-tête et pied compris. */}
    <style>{`body{--bg:${w.bg};--fg:${w.fg};--muted:${w.muted};--accent:${w.accent};--line:${w.line};--glow:${w.glow}}`}</style>
    <ProductHero slug={p.slug} refNo={p.ref} name={p.name} time={p.time} place={p.place} tagline={p.tagline} image={p.imagePlace} imageAlt={p.imageAlt} w={w} price={price} clock={<Clock timezone={p.timezone} />} />
    <Moment w={w} image={p.imageMoment} alt={`${p.place}, ${p.time}`} lines={p.narrative} coords={`${p.latitude}, ${p.longitude}`} clock={<Clock timezone={p.timezone} />} />
    <Notes w={w} identity={p.identity} top={p.topNotes} heart={p.heartNotes} base={p.baseNotes} signature={p.signature} signatureText={p.signatureText} image={p.imageDetail} />
    <section aria-labelledby="flacon" className="border-t border-line">
      <div className="wrap flex flex-wrap items-end justify-between gap-5 pt-[9vh]"><h2 id="flacon" className="text-[clamp(2.2rem,4.4vw,4.4rem)]">Le flacon</h2><p className="max-w-[34ch] text-muted">Un cylindre de verre, large et bas. Un bouchon rond au dessus plat. Faites-le tourner.</p></div>
      <Viewer slug={p.slug} name={p.name} w={w} />
    </section>
    <section id="acheter" aria-labelledby="acheter-t" className="wrap grid scroll-mt-16 items-center gap-x-[6vw] gap-y-10 border-t border-line py-[12vh] md:grid-cols-2">
      <div className="aspect-[4/5] overflow-hidden"><Image src={p.imageCampaign} alt={`Flacon ${p.name}`} width={1152} height={1440} sizes="(max-width: 768px) 92vw, 46vw" quality={82} className="h-full w-full object-cover" /></div>
      <div className="grid max-w-xl gap-8"><div><h2 id="acheter-t" className="city text-[clamp(3rem,6vw,6rem)]">{p.name}</h2><p className="mt-4 text-xl font-light">{p.identity}. Parfum unisexe.</p></div>
        <Buy name={p.name} variants={p.variants.map(({ id, label, priceCents, stock, volumeMl }) => ({ id, label, priceCents, stock, volumeMl }))} shipping={rates.map(({ name, priceCents, freeFromCents }) => ({ name, priceCents, freeFromCents }))} /></div>
    </section>
    {next.slug !== p.slug && <NextPerfume a={toActor(next)} />}
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
  </>);
}
