import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { Page } from "@/components/page";
import { db, orEmpty, shippingRates } from "@/db";
import { COUNTRIES } from "@/lib/forms";
import { fillLegal, LEGAL } from "@/lib/legal";
import { markdown } from "@/lib/markdown";
import { euro } from "@/lib/money";
import { getSettings } from "@/lib/settings";
export const revalidate = 3600;
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(LEGAL).map((page) => ({ page }));
type Props = { params: Promise<{ page: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> { const { page } = await params; return { title: LEGAL[page]?.title, alternates: { canonical: `/${page}` } }; }
export default async function Legal({ params }: Props) {
  const { page } = await params, l = LEGAL[page]; if (!l) notFound();
  const [s, rates] = await Promise.all([getSettings(), orEmpty(() => db.select().from(shippingRates).where(eq(shippingRates.active, true)).orderBy(asc(shippingRates.position)))]);
  const ship = rates.map((r) => `- **${r.name}** (${r.countries.map((c) => COUNTRIES[c] ?? c).join(", ")}) : ${euro(r.priceCents)}${r.freeFromCents !== null ? `, offerte dès ${euro(r.freeFromCents)}` : ""}. ${/confirmer/i.test(r.delay) || !r.delay ? `<span class="missing">À COMPLÉTER : délai</span>` : `${r.delay}.`}`).join("\n");
  return <Page title={l.title}>{!s.shop.legalValidated && <p className="mb-10 max-w-[38rem] border-l-2 border-current pl-4">Texte provisoire, en attente de validation juridique.</p>}<div className="prose-atlas" dangerouslySetInnerHTML={{ __html: markdown(fillLegal(s.pages[page] || l.body, s, ship)) }} /></Page>;
}
