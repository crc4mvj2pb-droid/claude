import Link from "next/link";
import { SAMPLES } from "@/engine/samples";
export function Works({ slugs }: { slugs?: string[] }) {
  return <div className="works">{SAMPLES.filter((s) => !slugs || slugs.includes(s.slug)).map((s) => (
    <Link key={s.slug} href={`/galerie/${s.slug}`} className="work">
      <div className="work-img"><img src={`/images/${s.slug === "horizon" ? "hero-gold" : s.slug}.webp`} alt={`${s.model.name}, ${s.type.toLowerCase()}`} loading="lazy" /><img src={`/images/plans/${s.slug}.svg`} alt="" className="plan" loading="lazy" /></div>
      <div className="work-cap"><h3>{s.model.name}</h3><span>{s.type}</span><p>{s.note}</p></div>
    </Link>))}</div>;
}
