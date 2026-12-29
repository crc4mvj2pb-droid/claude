"use client";
import Link from "next/link";
import { animate, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { world } from "@/lib/worlds";
import { RevealPhoto, useInView } from "./reveal";
import { useEnter, useStage, type Actor } from "./stage";
import { Turntable } from "./turntable";

/** Souris : survol. Tactile : premier toucher révèle, second ouvre. Clavier : le focus révèle, Entrée ouvre. */
export function useDiscover(onOpen: (e: React.MouseEvent) => void, active: boolean, set: (on: boolean) => void) {
  const touch = useRef(false);
  return {
    onPointerEnter: (e: PointerEvent) => { if (e.pointerType === "mouse") set(true); },
    onPointerLeave: (e: PointerEvent) => { if (e.pointerType === "mouse") set(false); },
    onPointerDown: (e: PointerEvent) => { touch.current = e.pointerType !== "mouse"; },
    onFocus: (e: React.FocusEvent) => { if (e.currentTarget.matches(":focus-visible") && !touch.current) set(true); },
    onBlur: () => { if (!touch.current) set(false); },
    onClick: (e: React.MouseEvent) => {
      if (touch.current && !active) { e.preventDefault(); set(true); return; }
      onOpen(e);
    },
  };
}

/** Accueil : six noms. Le survol fait apparaître la ville derrière toute la section. */
export function Destinations({ actors }: { actors: Actor[] }) {
  const [active, setActive] = useState<number | null>(null);
  const [shown, setShown] = useState(0);
  const [ref, near] = useInView<HTMLElement>("60% 0px 60% 0px");
  const bottle = useRef<HTMLDivElement>(null);
  const angle = useMotionValue(0), still = useReducedMotion();
  const { playing } = useStage();
  const cur = actors[active ?? shown]!;
  const w = active !== null ? world(cur.slug) : null;

  const choose = (k: number | null) => {
    if (playing) return;
    setActive(k);
    if (k === null) { if (!still) animate(angle, 0, { duration: 0.9, ease: [0.3, 0, 0.1, 1] }); return; }
    setShown(k);
    if (!still) { angle.jump(k % 2 ? 17 : -17); animate(angle, k % 2 ? -9 : 9, { duration: 2.2, ease: [0.16, 0.8, 0.2, 1] }); }
  };

  const follow = (e: PointerEvent) => { if (still || playing || active === null || e.pointerType !== "mouse") return; animate(angle, (e.clientX / window.innerWidth - 0.5) * 36, { duration: 1.1, ease: "easeOut" }); };

  return (
    <section ref={ref} id="destinations" onPointerMove={follow} className="relative isolate min-h-[100svh] overflow-hidden transition-colors duration-700" style={{ color: w ? "#f7f2e8" : undefined }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") choose(null); }} data-active={active !== null ? cur.slug : "repos"}>
      {near && actors.map((a, k) => (
        <RevealPhoto key={a.slug} on={active === k} src={a.image} alt="" kind={world(a.slug).reveal} sizes="100vw" className="-z-10">
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#0b0a09e0,#0b0a0980_50%,#0b0a0999)]" />
        </RevealPhoto>
      ))}
      <div className="wrap grid min-h-[100svh] items-center gap-x-10 py-24 md:grid-cols-[1fr_minmax(16rem,34vw)]">
        <ul className="order-2 md:order-1">
          {actors.map((a, k) => <Row key={a.slug} a={a} on={active === k} dim={active !== null && active !== k} set={(on) => choose(on ? k : null)} bottle={bottle} angle={angle} />)}
        </ul>
        <div className="order-1 mx-auto mb-6 w-[min(66vw,16rem)] md:order-2 md:mb-0 md:w-full md:max-w-[31rem]">
          <div ref={bottle} className="relative" style={{ visibility: playing ? "hidden" : "visible" }}>
            <div aria-hidden className="absolute inset-x-[-30%] top-[10%] bottom-[-5%] -z-10 rounded-full blur-3xl transition-opacity duration-1000" style={{ background: `radial-gradient(closest-side, ${world(cur.slug).glow}88, transparent)`, opacity: w ? 0.9 : 0 }} />
            <div className="relative aspect-[6/5]">{(near ? actors : [cur]).map((a) => <div key={a.slug} aria-hidden={a !== cur} className="absolute inset-0 transition-opacity duration-500" style={{ opacity: a === cur ? 1 : 0 }}><Turntable slug={a.slug} angle={angle} load={near && a === cur} alt={a === cur ? `Flacon ${a.name}` : ""} sizes="(max-width: 768px) 66vw, 496px" priority={near} /></div>)}</div>
          </div>
          <p className="mt-2 min-h-[3.4em] text-center transition-opacity duration-700 [text-shadow:0_0_1.1rem_#000,0_0_0.4rem_#0008] md:mt-5" style={{ opacity: w ? 1 : 0 }} aria-live="polite">{active !== null ? cur.atmosphere : ""}</p>
        </div>
      </div>
    </section>
  );
}

function Row({ a, on, dim, set, bottle, angle }: { a: Actor; on: boolean; dim: boolean; set: (on: boolean) => void; bottle: React.RefObject<HTMLDivElement | null>; angle: { get(): number } }) {
  const open = useEnter(a, bottle, angle);
  const { onPointerLeave: _l, ...d } = useDiscover(open, on, set);
  return (
    <li>
      <Link href={`/parfums/${a.slug}`} {...d} className="group flex items-baseline gap-[2.4vw] py-[0.55vh] outline-offset-0 transition-opacity duration-500" style={{ opacity: dim ? 0.42 : 1 }} aria-describedby={on ? undefined : undefined}>
        <span className="num w-[3ch] shrink-0 text-lg">{a.refNo}</span>
        <span className="city text-[clamp(2.7rem,min(8.6vw,12.6vh),9rem)] transition-[letter-spacing] duration-700 ease-atlas" style={{ letterSpacing: on ? "0.055em" : undefined }}>{a.name}</span>
        <span className={`num ml-auto text-xl transition-opacity duration-500 md:ml-0 ${on ? "opacity-100" : "opacity-0 max-md:opacity-60"}`}>{a.time}</span>
      </Link>
    </li>
  );
}
