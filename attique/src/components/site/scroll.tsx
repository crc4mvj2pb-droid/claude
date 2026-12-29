"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { Sample } from "@/engine/samples";

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
/** Avancement (0 à 1, amorti) d'une section épinglée, appelé à chaque image tant qu'elle est visible. */
export function usePinned(root: RefObject<HTMLElement | null>, cb: (p: number) => void) {
  const fn = useRef(cb);
  useEffect(() => { fn.current = cb; });
  useEffect(() => {
    let raf = 0, cur = -1, last = -1;
    const t = () => {
      raf = requestAnimationFrame(t); const el = root.current; if (!el) return;
      const b = el.getBoundingClientRect(); if (b.bottom < -80 || b.top > innerHeight + 80) return;
      const p = clamp(-b.top / Math.max(1, b.height - innerHeight));
      cur = cur < 0 ? p : cur + (p - cur) * 0.16;
      if (Math.abs(cur - last) > 0.0002) { last = cur; fn.current(cur); }
    };
    t(); return () => cancelAnimationFrame(raf);
  }, [root]);
}

/** Le plan se découvre en 3D au fil du défilement ; le trait reste manipulable au clavier et à la souris. */
export function Reveal({ left, right, leftAlt, rightAlt, children }: { left: string; right: string; leftAlt: string; rightAlt: string; children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null), box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const set = (v: number) => { box.current?.style.setProperty("--cut", `${v}%`); if (input.current) input.current.value = String(v); };
  usePinned(root, (p) => set(100 - ease((p - 0.08) / 0.8) * 100));
  return (
    <section className="reveal on-dark" ref={root}>
      <div className="reveal-stage">
        <div className="compare" ref={box} style={{ "--cut": "100%" } as React.CSSProperties}>
          <img src={right} alt={rightAlt} style={{ objectFit: "cover" }} loading="lazy" /><img src={left} alt={leftAlt} className="left" loading="lazy" />
          <div className="rule"><span className="grip"><svg width="18" height="12" viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5.5 1 1 6l4.5 5M12.5 1 17 6l-4.5 5" /></svg></span></div>
          <input ref={input} type="range" min={0} max={100} step={0.5} defaultValue={100} onChange={(e) => set(Number(e.target.value))} aria-label="Position entre le plan et la 3D" />
        </div>
        <div className="reveal-text">{children}</div>
      </div>
    </section>
  );
}

type Item = Pick<Sample, "slug" | "type" | "note"> & { name: string };
/** Les maisons défilent à l'horizontale ; chacune arrive en plan, puis prend matière. */
export function Reel({ items, children }: { items: Item[]; children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null), track = useRef<HTMLDivElement>(null), [on, setOn] = useState(0), n = items.length;
  usePinned(root, (p) => {
    const x = p * n, k = Math.min(n - 1, Math.floor(x)), f = x - k, pos = k + (k < n - 1 ? ease((f - 0.6) / 0.4) : 0);
    track.current!.style.transform = `translate3d(${-pos * 100}vw,0,0)`;
    [...track.current!.children].forEach((c, i) => {
      const el = c as HTMLElement, show = i < k ? 1 : i > k ? 0 : ease((f - (i ? 0.02 : 0.1)) / 0.4);
      el.style.setProperty("--plan", `${show * 100}%`); el.style.setProperty("--pan", `${20 + 60 * clamp((x - i - 0.1) / 0.7)}%`); el.style.setProperty("--zoom", String(1.13 - 0.1 * show - 0.03 * clamp(x - i)));
    });
    setOn(Math.round(pos));
  });
  const see = (i: number) => { const el = root.current!; scrollTo({ top: el.offsetTop + (el.offsetHeight - innerHeight) * ((i + 0.5) / n) }); };
  return (
    <section className="reel on-dark" ref={root} style={{ "--n": n } as React.CSSProperties}>
      <div className="reel-stage">
        <div className="reel-head">{children}<span aria-hidden="true">{on + 1} / {n}</span></div>
        <div className="reel-track" ref={track}>{items.map((s, i) => (
          <article key={s.slug}>
            <img src={`/images/${s.slug}.webp`} alt={`${s.name}, ${s.type.toLowerCase()}`} loading="lazy" /><img src={`/images/plans/${s.slug}.svg`} alt="" className="plan" loading="lazy" />
            <div className="reel-cap"><h3>{s.name}</h3><p>{s.note}</p><Link href={`/galerie/${s.slug}`} className="btn btn-line" onFocus={(e) => { if (e.target.matches(":focus-visible")) see(i); }}>Visiter</Link></div>
          </article>))}</div>
      </div>
    </section>
  );
}

/** Une image cadrée qui s'ouvre jusqu'à occuper tout l'écran. */
export function Opening({ src, alt, children }: { src: string; alt: string; children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null), box = useRef<HTMLDivElement>(null);
  usePinned(root, (p) => { const k = ease(p / 0.6); box.current!.style.setProperty("--in", String(1 - k)); box.current!.style.setProperty("--zoom", String(1.18 - 0.18 * ease(p))); });
  return <section className="opening on-dark" ref={root}><div className="opening-stage" ref={box}><img src={src} alt={alt} loading="lazy" /><div className="opening-text">{children}</div></div></section>;
}
