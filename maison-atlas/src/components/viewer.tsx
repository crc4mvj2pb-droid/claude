"use client";
import { useEffect, useRef, useState } from "react";
import { useMotionValue, useReducedMotion } from "motion/react";
import type { World } from "@/lib/worlds";
import { useInView } from "./reveal";
import { Turntable } from "./turntable";

type Control = { zoom: (d: number) => void; spin: (d: number) => void; reset: () => void };

/** Modèle 3D temps réel (public/models/flacon.glb). Three.js ne se charge qu'à l'approche de la section. */
export function Viewer({ slug, name, w }: { slug: string; name: string; w: World }) {
  const [ref, near] = useInView<HTMLDivElement>("30% 0px 30% 0px");
  const host = useRef<HTMLDivElement>(null), ctl = useRef<Control | null>(null);
  const [state, setState] = useState<"wait" | "ready" | "fallback">("wait");
  const still = useReducedMotion(), angle = useMotionValue(0);

  useEffect(() => {
    if (!near || !host.current) return;
    let dispose = () => {}, dead = false;
    import("./viewer-scene").then(({ mountViewer }) => mountViewer(host.current!, slug, { dark: w.dark, glow: w.glow, bg: w.bg, still: Boolean(still) }))
      .then((r) => { if (dead) return r.dispose(); dispose = r.dispose; ctl.current = r.control; setState("ready"); })
      .catch((e) => { console.warn("3D indisponible :", e instanceof Error ? e.message : e); if (!dead) setState("fallback"); });
    return () => { dead = true; dispose(); };
  }, [near, slug, w, still]);

  const key = (e: React.KeyboardEvent) => {
    const m: Record<string, () => void> = { ArrowLeft: () => ctl.current?.spin(-0.3), ArrowRight: () => ctl.current?.spin(0.3), "+": () => ctl.current?.zoom(1), "-": () => ctl.current?.zoom(-1), Home: () => ctl.current?.reset() };
    if (m[e.key]) { e.preventDefault(); m[e.key]!(); }
  };
  const b = "min-h-11 px-3 link link-quiet";
  return (
    <div ref={ref} className="relative h-[min(86svh,54rem)] w-full" data-viewer={state}>
      <div ref={host} tabIndex={0} role="application" aria-label={`Flacon ${name} en 3D. Flèches pour tourner, plus et moins pour zoomer.`} onKeyDown={key} className={`absolute inset-0 cursor-grab touch-pan-y transition-opacity duration-1000 outline-offset-[-6px] active:cursor-grabbing ${state === "ready" ? "opacity-100" : "opacity-0"}`} />
      {state !== "ready" && <div className={`pointer-events-none absolute inset-0 grid place-items-center transition-opacity ${state === "wait" ? "opacity-40" : ""}`}><Turntable slug={slug} angle={angle} alt={`Flacon ${name}`} sizes="60vh" className="w-[min(80vw,60svh)]" /></div>}
      {state === "ready" && <div className="absolute inset-x-0 bottom-4 flex justify-center gap-2 text-fg">
        <button type="button" className={b} onClick={() => ctl.current?.zoom(-1)}>Éloigner</button><button type="button" className={b} onClick={() => ctl.current?.zoom(1)}>Rapprocher</button><button type="button" className={b} onClick={() => ctl.current?.reset()}>Vue de face</button>
      </div>}
    </div>
  );
}
