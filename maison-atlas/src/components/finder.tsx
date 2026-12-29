"use client";
import Image from "next/image";
import { animate, useMotionValue, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { euro } from "@/lib/money";
import { QUESTIONS, rank } from "@/lib/trouver";
import { world } from "@/lib/worlds";
import { useCart } from "./cart";
import { RevealPhoto } from "./reveal";
import { useEnter, useStage, type Actor } from "./stage";
import { Turntable } from "./turntable";

export type Candidate = Actor & { variant: { id: number; label: string; priceCents: number } | null };

/** Trois questions : à chaque réponse, les flacons qui s'éloignent s'effacent. */
export function Finder({ list }: { list: Candidate[] }) {
  const [answers, setAnswers] = useState<string[]>([]), [hover, setHover] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null), moved = useRef(false);
  const q = QUESTIONS[answers.length];

  useEffect(() => { // réponse déjà donnée depuis l'accueil
    const h = new URLSearchParams(window.location.search).get("heure");
    if (h && QUESTIONS[0]!.choices.some((c) => c.id === h)) setAnswers([h]);
  }, []);
  useEffect(() => { if (moved.current) { window.scrollTo({ top: 0 }); title.current?.focus({ preventScroll: true }); } }, [answers.length]);

  const go = (next: string[]) => { moved.current = true; setHover(null); setAnswers(next); };
  const slugs = list.map((p) => p.slug), order = rank(answers, slugs), first = list.find((p) => p.slug === order[0]?.slug);
  if (!first) return null;
  if (!q) return <Result key={first.slug} p={first} second={list.find((p) => p.slug === order[1]?.slug)} answers={answers} title={title} back={() => go(answers.slice(0, -1))} restart={() => go([])} />;

  const preview = rank(hover ? [...answers, hover] : answers, slugs), max = Math.max(1, preview[0]!.score);
  const near = (s: string) => (answers.length || hover ? (preview.find((r) => r.slug === s)!.score) / max : 1);
  return (
    <section className="wrap flex min-h-[100svh] flex-col justify-between gap-8 pt-[7.5rem] pb-8">
      <div>
        <h1 ref={title} tabIndex={-1} className="max-w-[16ch] text-[clamp(2.4rem,5.4vw,5.6rem)] leading-[0.98] font-[210] outline-none">{q.title}</h1>
        <ul key={q.id} className={`mt-[5vh] grid ${q.choices.length > 4 ? "md:grid-cols-2 md:gap-x-[5vw]" : "max-w-3xl"}`} onPointerLeave={() => setHover(null)}>
          {q.choices.map((c, i) => (
            <li key={c.id} className="border-t border-line [animation:fade_.7s_var(--ease-atlas)_both]" style={{ animationDelay: `${i * 0.07}s` }}>
              <button type="button" onClick={() => go([...answers, c.id])} onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover(c.id); }} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setHover(c.id); }} onBlur={() => setHover(null)}
                className="w-full py-[1.7vh] text-left text-[clamp(1.5rem,2.7vw,2.6rem)] leading-tight font-[260] transition-[padding] duration-500 ease-atlas hover:pl-4 focus-visible:pl-4">{c.label}</button>
            </li>))}
        </ul>
        <p className="mt-6 flex min-h-8 flex-wrap items-center gap-x-8 gap-y-2"><span className="num text-muted" role="status">Question {answers.length + 1} sur {QUESTIONS.length}</span>{answers.length > 0 && <button type="button" className="link" onClick={() => go(answers.slice(0, -1))}>Revenir</button>}</p>
      </div>
      <ul aria-hidden className="mx-auto grid w-full max-w-6xl grid-cols-6 items-end">
        {list.map((p) => { const n = near(p.slug); return (
          <li key={p.slug} className="transition-[opacity,transform] duration-1000 ease-atlas" style={{ opacity: 0.1 + n * 0.9, transform: `scale(${0.72 + n * 0.28})`, transformOrigin: "bottom" }}>
            <Image src={`/flacons/${p.slug}.webp`} alt="" width={720} height={600} sizes="(max-width: 1152px) 16vw, 192px" className="w-full" />
          </li>); })}
      </ul>
    </section>
  );
}

function Result({ p, second, answers, title, back, restart }: { p: Candidate; second?: Candidate; answers: string[]; title: React.RefObject<HTMLHeadingElement | null>; back: () => void; restart: () => void }) {
  const w = world(p.slug), still = useReducedMotion(), bottle = useRef<HTMLDivElement>(null), angle = useMotionValue(0);
  const [on, setOn] = useState(false), [error, setError] = useState(""), [busy, start] = useTransition();
  const open = useEnter(p, bottle, angle), { playing } = useStage(), { add } = useCart();
  useEffect(() => {
    const t = setTimeout(() => setOn(true), 120);
    const spin = still ? null : animate(angle, [0, 360], { duration: 3.2, delay: 0.35, ease: [0.4, 0, 0.1, 1] });
    return () => { clearTimeout(t); spin?.stop(); };
  }, [angle, still]);
  const echo = answers.map((a, i) => QUESTIONS[i]!.choices.find((c) => c.id === a)!.echo).join(", "), v = p.variant;
  return (
    <section className="relative isolate flex min-h-[100svh] items-end overflow-hidden bg-[#14120f] text-ivory" data-result={p.slug}>
      <style>{`body .site-header[data-solid="false"]{color:#f4f0e7}`}</style>
      <RevealPhoto on={on} src={p.image} alt="" kind={w.reveal} sizes="100vw" quality={82} className="-z-10" priority><div className="absolute inset-0 bg-[linear-gradient(to_top,#0b0a09f2,#0b0a0999_45%,#0b0a0966_85%,#0b0a09b3)] wide:bg-[linear-gradient(#0b0a0999,transparent_20%),linear-gradient(to_right,#0b0a09eb,#0b0a0999_48%,#0b0a0940)]" /></RevealPhoto>
      <div className="wrap grid items-center gap-x-[4vw] gap-y-4 pt-24 pb-10 wide:min-h-[100svh] wide:grid-cols-[1fr_min(42vw,34rem)]">
        <div ref={bottle} className="relative mx-auto w-[min(72vw,19rem)] wide:order-2 wide:w-full" style={{ visibility: playing ? "hidden" : "visible" }}>
          <div aria-hidden className="absolute inset-x-[-20%] inset-y-[5%] -z-10 blur-3xl" style={{ background: `radial-gradient(closest-side, ${w.glow}88, transparent)` }} />
          <Turntable slug={p.slug} angle={angle} set="s" load alt={`Flacon ${p.name}`} sizes="(max-width: 768px) 72vw, 544px" priority />
        </div>
        <div className="grid gap-5">
          <p className="max-w-[36ch] text-xl font-light">Vous avez choisi {echo}.</p>
          <h1 ref={title} tabIndex={-1} className="city text-[clamp(3.8rem,min(12vw,20svh),12rem)] outline-none"><span className="sr-only">Votre parfum : </span>{p.name}</h1>
          <p className="flex flex-wrap items-baseline gap-x-4"><span className="num text-3xl font-light">{p.time}</span><span>{p.place}</span></p>
          <p className="max-w-[34ch] text-xl font-light">{p.atmosphere}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <Link href={`/parfums/${p.slug}`} onClick={open} className="btn !border-ivory !bg-ivory !text-ink">Entrer dans {p.name}</Link>
            {v && <button type="button" className="btn btn-line" disabled={busy} aria-busy={busy} onClick={() => { setError(""); start(async () => setError((await add(v.id, 1)) ?? "")); }}>{busy ? "Un instant…" : `Ajouter ${v.label}, ${euro(v.priceCents)}`}</button>}
          </div>
          {error && <p role="alert" className="error bg-paper px-3 py-2">{error}</p>}
          <p className="flex flex-wrap gap-x-8 gap-y-2 pt-2">{second && <Link href={`/parfums/${second.slug}`} className="link">Tout près : {second.name}</Link>}<button type="button" className="link" onClick={back}>Changer ma dernière réponse</button><button type="button" className="link" onClick={restart}>Recommencer</button></p>
        </div>
      </div>
    </section>
  );
}
