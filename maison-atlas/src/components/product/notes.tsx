"use client";
import { useState } from "react";
import type { World } from "@/lib/worlds";
import { Rise, ScrollPhoto } from "../reveal";

type P = { w: World; identity: string; top: string[]; heart: string[]; base: string[]; signature: string; signatureText: string; image: string };
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^accord de |^touche subtile de /, "");

export function Notes({ w, identity, top, heart, base, signature, signatureText, image }: P) {
  const rows = [["Tête", "Les premières minutes", top], ["Cœur", "Les heures qui suivent", heart], ["Fond", "Ce qui reste sur la peau", base]] as const;
  const [hot, setHot] = useState<number | null>(null);
  const list = (notes: readonly string[]) => notes.map((n) => {
    const sig = norm(n) === norm(signature);
    return <li key={n} className={sig ? "text-accent" : ""}>{n}{sig && <span className="sr-only"> (ingrédient signature)</span>}</li>;
  });
  const [t, setT] = useState<number | null>(null); // curseur du temps, 0 à 100
  const dim = (i: number) => ({ opacity: hot !== null ? (hot === i ? 1 : 0.4) : t !== null ? Math.max(0.4, 1 - Math.abs(t - i * 50) / 62) : 1 });
  const ev = (i: number) => ({ onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === "mouse") setHot(i); }, onPointerLeave: () => setHot(null) });
  return (
    <section aria-labelledby="pyramide" className="wrap py-[14vh]">
      <Rise className="mb-[9vh] grid gap-5 md:grid-cols-[1fr_1fr] md:items-end"><h2 id="pyramide" className="text-[clamp(2.2rem,4.4vw,4.4rem)]">La pyramide olfactive</h2><p className="max-w-[34ch] text-xl font-light md:justify-self-end">{identity}.</p></Rise>
      <div className="mb-[7vh] md:max-w-[34rem]"><label htmlFor="temps" className="text-xl font-light">Faites passer les heures</label>
        <input id="temps" type="range" className="meridien" min={0} max={100} step={1} value={t ?? 0} aria-valuetext={rows[Math.round((t ?? 0) / 50)]![1]} onChange={(e) => { setHot(null); setT(Number(e.target.value)); }} />
        <p className="flex justify-between text-base text-muted"><span>Premières minutes</span><span>Sur la peau</span></p></div>
      {w.notes === "strates" && <div>{rows.map(([t, s, n], i) => (
        <div key={t} {...ev(i)} style={dim(i)} className={`grid gap-3 border-t border-line transition-opacity duration-500 md:grid-cols-[14rem_1fr] ${["py-6", "py-10", "py-16"][i]}`}>
          <div><h3 className="text-2xl">{t}</h3><p className="text-muted">{s}</p></div><ul className={`flex flex-wrap gap-x-[0.9em] font-[230] leading-tight ${["text-[clamp(1.5rem,2.6vw,2.5rem)]", "text-[clamp(1.8rem,3.4vw,3.4rem)]", "text-[clamp(2.1rem,4.4vw,4.6rem)]"][i]}`}>{list(n)}</ul>
        </div>))}</div>}
      {w.notes === "colonnes" && <div className="grid border-y border-line md:grid-cols-3 md:divide-x md:divide-line">{rows.map(([t, s, n], i) => (
        <div key={t} {...ev(i)} style={dim(i)} className={`flex flex-col justify-between gap-16 border-line py-8 transition-opacity duration-500 max-md:border-b md:min-h-[26rem] md:px-8 md:first:pl-0 ${["", "md:pt-20", "md:pt-32"][i]}`}>
          <ul className="grid gap-1 text-[clamp(1.6rem,2.3vw,2.4rem)] leading-tight font-[250]">{list(n)}</ul><div><h3 className="text-2xl">{t}</h3><p className="text-muted">{s}</p></div>
        </div>))}</div>}
      {w.notes === "derive" && <div className="grid gap-16">{rows.map(([t, s, n], i) => (
        <div key={t} {...ev(i)} style={dim(i)} className={`transition-opacity duration-500 ${["", "md:ml-[24vw]", "md:ml-[48vw]"][i]}`}>
          <h3 className="text-2xl">{t}</h3><p className="mb-4 text-muted">{s}</p><ul className="grid gap-1 text-[clamp(1.7rem,2.8vw,2.8rem)] leading-tight font-[220]">{list(n)}</ul>
        </div>))}</div>}
      <div className={`mt-[14vh] grid items-center gap-x-[6vw] gap-y-10 md:grid-cols-12 ${w.dark ? "" : ""}`}>
        <ScrollPhoto src={image} alt={w.detailLabel} kind={w.reveal} sizes="(max-width: 768px) 100vw, 58vw" frame={`aspect-[4/3] md:col-span-7 ${["salon", "vide", "horizon"].includes(w.scene) ? "md:order-2" : ""}`} />
        <Rise className="grid gap-5 md:col-span-5"><h3 className="text-[clamp(2rem,3.8vw,4rem)] text-accent">{signature}</h3><p className="text-muted">Ingrédient signature</p><p className="max-w-[34ch] text-xl font-light">{signatureText}</p></Rise>
      </div>
    </section>
  );
}
