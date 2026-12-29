import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getArticle, getProduct, listArticles } from "@/lib/catalog";
import { SITE_URL } from "@/lib/env";
import { markdown } from "@/lib/markdown";
export const revalidate = 3600;
type Props = { params: Promise<{ slug: string }> };
export const generateStaticParams = async () => (await listArticles()).map((a) => ({ slug: a.slug }));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await getArticle((await params).slug);
  return a ? { title: a.title, description: a.excerpt, alternates: { canonical: `/journal/${a.slug}` }, openGraph: { type: "article", title: a.title, description: a.excerpt, images: [a.cover], publishedTime: a.publishedAt?.toISOString() } } : {};
}
export default async function ArticlePage({ params }: Props) {
  const a = await getArticle((await params).slug);
  if (!a) notFound();
  const p = a.productSlug ? await getProduct(a.productSlug) : null;
  const ld = { "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.excerpt, image: `${SITE_URL}${a.cover}`, datePublished: a.publishedAt?.toISOString(), dateModified: a.updatedAt.toISOString(), publisher: { "@type": "Organization", name: "MAISON ATLAS" } };
  return (
    <article className="pt-[16vh]">
      <header className="wrap grid gap-6"><p className="text-muted"><Link href="/journal" className="link">Journal</Link>, {a.category.toLowerCase()}</p><h1 className="max-w-[16ch] text-[clamp(2.7rem,7vw,7.4rem)] leading-[0.97] font-[210]">{a.title}</h1><p className="max-w-[40ch] text-2xl font-light">{a.excerpt}</p></header>
      <div className="relative mt-[8vh] h-[72svh]"><Image src={a.cover} alt={a.coverAlt} fill priority sizes="100vw" quality={82} className="object-cover" /></div>
      <div className="wrap grid gap-x-[6vw] gap-y-14 py-[12vh] md:grid-cols-[1fr_minmax(0,38rem)_1fr]">
        <p className="num text-muted">{a.publishedAt?.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" })}</p>
        <div className="prose-atlas text-[1.25rem] leading-[1.7]" dangerouslySetInnerHTML={{ __html: markdown(a.body) }} />
        {p && <Link href={`/parfums/${p.slug}`} className="group w-44 self-end justify-self-center text-center"><Image src={`/flacons/${p.slug}-s.webp`} alt="" width={280} height={440} className="mx-auto w-28 transition-transform duration-1000 ease-atlas group-hover:-translate-y-2" /><span className="mt-3 block uppercase">{p.name}</span></Link>}
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
    </article>);
}
