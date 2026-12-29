import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StartSample } from "@/components/app/forms";
import { Footer, Header } from "@/components/site/chrome";
import { SampleViewer } from "@/components/site/SampleViewer";
import { Works } from "@/components/site/Works";
import { area } from "@/engine/geom2d";
import { material } from "@/engine/materials";
import { SAMPLES, sample } from "@/engine/samples";
type Ctx = { params: Promise<{ slug: string }> };
export const generateStaticParams = () => SAMPLES.map(({ slug }) => ({ slug }));
export async function generateMetadata({ params }: Ctx): Promise<Metadata> { const s = sample((await params).slug); return s ? { title: s.model.name, description: s.note } : {}; }
export default async function Page({ params }: Ctx) {
  const s = sample((await params).slug);
  if (!s) notFound();
  const m = s.model, m2 = Math.round(m.levels.reduce((t, l) => t + l.rooms.reduce((q, r) => q + area(r.polygon), 0), 0)), others = SAMPLES.filter((o) => o.slug !== s.slug).slice(0, 2).map((o) => o.slug);
  return <><Header current="/galerie" /><main id="contenu"><SampleViewer slug={s.slug} />
    <section className="band sheet"><div className="stack"><h1>{m.name}</h1><p className="lede">{s.note}</p><StartSample slug={s.slug} className="btn btn-dark" /></div>
      <dl className="facts wide"><div><dt>Type</dt><dd>{s.type}</dd></div><div><dt>Surface</dt><dd>{m2} m²</dd></div><div><dt>Niveaux</dt><dd>{m.levels.length}</dd></div><div><dt>Façade</dt><dd>{material(m.finishes.facade).label}</dd></div><div><dt>Toiture</dt><dd>{material(m.finishes.roof).label}</dd></div></dl>
      <img src={`/images/plans/${s.slug}.svg`} alt={`Plan du rez-de-chaussée, ${m.name}`} loading="lazy" /></section>
    <section className="band band-brume"><h2 style={{ marginBottom: "2.5rem", fontSize: "var(--t3)" }}>À visiter ensuite</h2><Works slugs={others} /></section></main><Footer /></>;
}
