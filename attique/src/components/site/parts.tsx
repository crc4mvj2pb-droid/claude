"use client";
import Lenis from "lenis";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { Choice, Slider, Swatches } from "@/components/ui";
import { sample } from "@/engine/samples";
import { usePinned } from "./scroll";

export function SmoothScroll() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce), (hover: none)").matches) return;
    const l = new Lenis({ lerp: 0.11, anchors: true }); let raf = 0;
    const t = (n: number) => { l.raf(n); raf = requestAnimationFrame(t); }; raf = requestAnimationFrame(t);
    return () => { cancelAnimationFrame(raf); l.destroy(); };
  }, []);
  return null;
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
  // Tant que personne n'y touche, le défilement change les matières, la toiture puis l'heure.
  usePinned(root, (p) => {
    if (touched) return;
    setSkin(p < 0.22 ? "wood-cedar" : p < 0.4 ? "stone" : p < 0.58 ? "brick-white" : "wood-burnt"); setRoof(p < 0.58 ? "flat" : "gable");
    setHour(p < 0.7 ? 15 : Math.min(21, 15 + Math.round(((p - 0.7) / 0.26) * 24) / 4));
  });
  const act = <T,>(f: (v: T) => void) => (v: T) => { setTouched(true); f(v); };
  return (
    <section className="demo-pin" ref={root}><div className="demo">
      <div className="demo-view" onPointerDown={() => setTouched(true)}><img className="demo-poster" src="/images/film/112.webp" alt="" loading="lazy" />{near && <Viewer model={model} light hour={hour} cut={open ? 0 : null} autoRotate={!touched} paused={!seen} label="Villa de démonstration en 3D. Glissez pour tourner autour." />}</div>
      <div className="demo-panel">
        <div className="stack" style={{ gap: ".5rem" }}><h2>Prenez‑la en main</h2><p className="muted">Cette maison est en 3D, en direct. Glissez pour en faire le tour.</p></div>
        <Swatches label="Façade de l'étage" ids={near ? FACADES : []} value={skin} onChange={act(setSkin)} />
        <Choice label="Toiture" value={roof} options={ROOFS} onChange={act(setRoof)} />
        <Slider label="Heure" value={hour} min={7} max={21.5} step={0.25} text={hourLabel(hour)} onChange={act(setHour)} />
        <button type="button" className="btn btn-line" onClick={() => act(setOpen)(!open)}>{open ? "Refermer la maison" : "Ouvrir la maison"}</button>
      </div>
    </div></section>
  );
}
