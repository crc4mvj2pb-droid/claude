"use client";
import Link from "next/link";
import { animate, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { world, worldVars } from "@/lib/worlds";
import { useDiscover } from "../destinations";
import { RevealPhoto, useInView } from "../reveal";
import { useEnter, useStage, type Actor } from "../stage";
import { Turntable } from "../turntable";

export function NextPerfume({ a }: { a: Actor }) {
  const w = world(a.slug), [on, set] = useState(false), [ref, near] = useInView<HTMLElement>("50% 0px 50% 0px"), still = useReducedMotion();
  const bottle = useRef<HTMLDivElement>(null), angle = useMotionValue(0), { playing } = useStage();
  const d = useDiscover(useEnter(a, bottle, angle), on, set);
  useEffect(() => { if (!still && !playing) { const c = animate(angle, on ? 16 : -12, { duration: 1.8, ease: [0.2, 0.7, 0.15, 1] }); return () => c.stop(); } }, [on, still, playing, angle]);
  return (
    <section ref={ref} aria-label="Découvrir un autre parfum" style={worldVars(w)}>
      <Link href={`/parfums/${a.slug}`} {...d} className="relative isolate grid h-[92svh] min-h-[34rem] content-between overflow-hidden bg-bg p-[4.5vw] text-fg outline-offset-[-8px]">
        <div className="absolute inset-0 -z-10">{near && <RevealPhoto on={on} src={a.image} alt="" kind={w.reveal} sizes="100vw"><div className="absolute inset-0 bg-black/45" /></RevealPhoto>}</div>
        <span className="flex justify-between text-xl transition-colors duration-700" style={{ color: on ? "#f7f2e8" : undefined }}><span>Prochaine destination</span><span className="num">{a.refNo}</span></span>
        <div ref={bottle} className="absolute top-1/2 left-1/2 w-[min(80vw,52svh)] -translate-x-1/2 -translate-y-1/2" style={{ visibility: playing === a.slug ? "hidden" : "visible" }}><Turntable slug={a.slug} angle={angle} load={near} alt={`Flacon ${a.name}`} sizes="52vh" /></div>
        <span className="flex items-end justify-between gap-6 transition-colors duration-700" style={{ color: on ? "#f7f2e8" : undefined }}><span className="city text-[clamp(3.4rem,12vw,12rem)]">{a.name}</span><span className="num text-3xl font-light">{a.time}</span></span>
      </Link>
    </section>
  );
}
