"use client";
import Lenis from "lenis";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { Choice, Slider, Swatches } from "@/components/ui";
import { sample } from "@/engine/samples";

export function SmoothScroll() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce), (hover: none)").matches) return;
    const l = new Lenis({ lerp: 0.11, anchors: true }); let raf = 0;
    const t = (n: number) => { l.raf(n); raf = requestAnimationFrame(t); }; raf = requestAnimationFrame(t);
    return () => { cancelAnimationFrame(raf); l.destroy(); };
  }, []);
  return null;
}

export function Compare({ left, right, leftAlt, rightAlt }: { left: string; right: string; leftAlt: string; rightAlt: string }) {
  const [cut, setCut] = useState(46);
  return (
    <div className="compare" style={{ "--cut": `${cut}%` } as React.CSSProperties}>
      <img src={right} alt={rightAlt} loading="lazy" style={{ objectFit: "cover" }} /><img src={left} alt={leftAlt} className="left" loading="lazy" />
      <div className="rule"><span className="grip"><svg width="18" height="12" viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5.5 1 1 6l4.5 5M12.5 1 17 6l-4.5 5" /></svg></span></div>
      <input type="range" min={0} max={100} step={0.5} value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label="Position entre le plan et la 3D" aria-valuetext={`${Math.round(cut)} % de plan`} />
    </div>
  );
}

export function Parallax({ src, alt, children }: { src: string; alt: string; children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null), img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0; const t = () => { raf = requestAnimationFrame(t); const b = root.current!.getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight) return; img.current!.style.transform = `translate3d(0, ${((b.top + b.height / 2 - innerHeight / 2) / innerHeight) * -7}%, 0)`; };
    t(); return () => cancelAnimationFrame(raf);
  }, []);
  return <section className="full on-dark" ref={root}><img ref={img} src={src} alt={alt} loading="lazy" /><div className="full-text">{children}</div></section>;
}

const Viewer = dynamic(() => import("@/components/viewer/Viewer").then((m) => m.Viewer), { ssr: false });
const FACADES = ["wood-cedar", "wood-burnt", "stone", "brick-white", "roof-zinc", "plaster-sand"];
const ROOFS = [["flat", "Plate"], ["gable", "Deux pans"], ["hip", "Quatre pans"]] as const;
export const hourLabel = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

/** Le vrai moteur du studio, sur la villa de démonstration. */
export function LiveDemo() {
  const root = useRef<HTMLElement>(null), [near, setNear] = useState(false), [seen, setSeen] = useState(false);
  const [skin, setSkin] = useState("wood-cedar"), [roof, setRoof] = useState<"flat" | "gable" | "hip">("flat"), [hour, setHour] = useState(17), [open, setOpen] = useState(false), [touched, setTouched] = useState(false);
  useEffect(() => { const o = new IntersectionObserver(([e]) => { setSeen(e.isIntersecting); if (e.isIntersecting) setNear(true); }, { rootMargin: "25%" }); o.observe(root.current!); return () => o.disconnect(); }, []);
  const model = useMemo(() => { const m = structuredClone(sample("horizon")!.model); m.levels[1].walls.forEach((w) => { if (w.facade) w.facade = skin; }); m.roof = { ...m.roof, type: roof, pitch: roof === "gable" ? 32 : 22 }; if (roof !== "flat") m.finishes.roof = "roof-slate"; return m; }, [skin, roof]);
  const act = <T,>(f: (v: T) => void) => (v: T) => { setTouched(true); f(v); };
  return (
    <section className="demo" ref={root}>
      <div className="demo-view" onPointerDown={() => setTouched(true)}><img className="demo-poster" src="/images/film/112.webp" alt="" loading="lazy" />{near && <Viewer model={model} light hour={hour} cut={open ? 0 : null} autoRotate={!touched} paused={!seen} label="Villa de démonstration en 3D. Glissez pour tourner autour." />}</div>
      <div className="demo-panel">
        <div className="stack" style={{ gap: ".5rem" }}><h2>Prenez‑la en main</h2><p className="muted">Cette maison est en 3D, en direct. Glissez pour en faire le tour.</p></div>
        <Swatches label="Façade de l'étage" ids={near ? FACADES : []} value={skin} onChange={act(setSkin)} />
        <Choice label="Toiture" value={roof} options={ROOFS} onChange={act(setRoof)} />
        <Slider label="Heure" value={hour} min={7} max={21.5} step={0.25} text={hourLabel(hour)} onChange={act(setHour)} />
        <button type="button" className="btn btn-line" onClick={() => act(setOpen)(!open)}>{open ? "Refermer la maison" : "Ouvrir la maison"}</button>
      </div>
    </section>
  );
}
