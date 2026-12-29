"use client";
import Link from "next/link";
import { animate, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { world, worldVars } from "@/lib/worlds";
import { useDiscover } from "./destinations";
import { RevealPhoto, useInView } from "./reveal";
import { useEnter, useStage, type Actor } from "./stage";
import { Turntable } from "./turntable";

/** Chaque flacon a son propre mouvement au survol : [angle de départ, angle final, déplacement x, déplacement y (%)] */
const GESTE: Record<string, [number, number, number, number]> = { paris: [0, -16, -4, 1], london: [0, 10, 0, -2], rome: [0, 18, 6, 0], tokyo: [0, -9, 3, -5], mexico: [0, 14, -3, 3], "new-york": [0, -18, 7, 1] };

export function CollectionGrid({ actors, from }: { actors: Actor[]; from: Record<string, string> }) {
  const [active, setActive] = useState<string | null>(null);
  return <ul className="grid border-t border-line md:grid-cols-2 xl:grid-cols-3" onPointerLeave={(e) => { if (e.pointerType === "mouse") setActive(null); }}>{actors.map((a, i) => <Cell key={a.slug} a={a} price={from[a.slug]} on={active === a.slug} set={(v) => setActive(v ? a.slug : null)} eager={i < 3} />)}</ul>;
}

function Cell({ a, price, on, set, eager }: { a: Actor; price?: string; on: boolean; set: (v: boolean) => void; eager: boolean }) {
  const w = world(a.slug), g = GESTE[a.slug] ?? [0, 12, 0, 0];
  const [ref, near] = useInView<HTMLLIElement>("40% 0px 40% 0px");
  const bottle = useRef<HTMLDivElement>(null), angle = useMotionValue(0), still = useReducedMotion();
  const { playing } = useStage();
  const handlers = useDiscover(useEnter(a, bottle, angle), on, set);
  useEffect(() => { if (still || playing) return; const c = animate(angle, on ? g[1] : g[0], { duration: on ? 1.9 : 1, ease: [0.2, 0.7, 0.15, 1] }); return () => c.stop(); }, [on, still, playing, angle, g]);
  const follow = (e: PointerEvent) => { if (still || playing || !on || e.pointerType !== "mouse") return; const r = e.currentTarget.getBoundingClientRect(); animate(angle, ((e.clientX - r.left) / r.width - 0.5) * 36, { duration: 0.9, ease: "easeOut" }); };
  const back = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(back.current), []);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  useMotionValueEvent(scrollYProgress, "change", (t) => { if (!still && !playing && !on && window.matchMedia("(hover: none)").matches) { angle.stop(); angle.set((t - 0.5) * 44); clearTimeout(back.current); back.current = setTimeout(() => animate(angle, 0, { duration: 0.9, ease: "easeOut" }), 180); } }); // puis il revient de face
  return (
    <li ref={ref} onPointerMove={follow} className="relative isolate border-b border-line md:border-r">
      <Link href={`/parfums/${a.slug}`} {...handlers} style={worldVars(w)} data-on={on}
        className="relative flex h-[min(82svh,46rem)] min-h-[32rem] flex-col justify-between overflow-hidden p-6 outline-offset-[-6px] transition-colors duration-700 md:p-8" >
        <div className="absolute inset-0 -z-10">
          {near && <RevealPhoto on={on} src={a.image} alt="" kind={w.reveal} sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw">
            <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#0b0a0999,#0b0a0926_35%,#0b0a0933_60%,#0b0a09cc)]" />
          </RevealPhoto>}
        </div>
        <span className="flex items-baseline justify-between transition-colors duration-700" style={{ color: on ? "#f7f2e8" : "#14120f" }}>
          <span className="num text-lg">{a.refNo}</span><span className={`num text-lg transition-opacity duration-700 ${on ? "opacity-100" : "opacity-0"}`}>{a.time}</span>
        </span>
        <span className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="relative block w-[min(80%,21rem)] -translate-y-[3%]">
            <span aria-hidden className="absolute inset-x-[-40%] top-[5%] bottom-[-8%] -z-10 blur-3xl transition-opacity duration-1000" style={{ background: `radial-gradient(closest-side, ${w.glow}99, transparent)`, opacity: on ? 1 : 0 }} />
            <span aria-hidden className="absolute inset-x-[8%] bottom-[3%] -z-10 h-[4%] rounded-[50%] bg-black/30 blur-md transition-opacity duration-700" style={{ opacity: on ? 0.9 : 0.55 }} />
            <div ref={bottle} className="transition-transform duration-[1500ms] ease-atlas" style={{ transform: on ? `translate(${g[2]}%, ${g[3]}%) scale(1.045)` : "none", visibility: playing === a.slug ? "hidden" : "visible" }}>
              <Turntable slug={a.slug} angle={angle} load={near} alt={`Flacon ${a.name}`} sizes="336px" priority={eager} />
            </div>
          </span>
        </span>
        <span className="grid gap-1 transition-colors duration-700" style={{ color: on ? "#f7f2e8" : "#14120f" }}>
          <span className="flex items-end justify-between gap-4">
            <span className="city text-[clamp(2.6rem,4.2vw,4.4rem)]">{a.name}</span>
            {price && <span className="num whitespace-nowrap">{price}</span>}
          </span>
          <span className={`min-h-[4.9em] max-w-[32ch] transition-[opacity,translate] duration-700 ease-atlas ${on ? "opacity-100 delay-200" : "translate-y-2 opacity-0"}`}>
            {a.atmosphere}<span className="hidden pointer-coarse:block pointer-coarse:pt-1 pointer-coarse:underline pointer-coarse:underline-offset-4">Toucher à nouveau pour entrer</span>
          </span>
        </span>
      </Link>
    </li>
  );
}
