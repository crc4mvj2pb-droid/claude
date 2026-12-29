"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { minutes } from "@/lib/worlds";

export type Heure = { slug: string; name: string; time: string; place: string };
const NIGHT = new Set(["london", "paris"]);

/** Le même flacon, la même pierre, six heures du monde. La position du curseur règle l'heure, donc la lumière. */
export function HeroHeures({ heures, slogan, cta }: { heures: Heure[]; slogan: string; cta: string }) {
  const list = [...heures].sort((a, b) => minutes(a.time) - minutes(b.time));
  const start = Math.max(0, list.findIndex((h) => h.slug === "rome"));
  const [i, setI] = useState(start);
  const [ready, setReady] = useState(false);
  const root = useRef<HTMLElement>(null), moved = useRef(0), swipe = useRef<number | null>(null);
  const cur = list[i]!, dark = NIGHT.has(cur.slug);

  useEffect(() => { // les cinq autres lumières ne se chargent qu'une fois la première affichée
    const go = () => setReady(true);
    const t = setTimeout(go, 1600);
    window.addEventListener("pointermove", go, { once: true });
    return () => { clearTimeout(t); window.removeEventListener("pointermove", go); };
  }, []);
  useEffect(() => {
    const el = root.current!;
    const io = new IntersectionObserver(([e]) => { document.body.dataset.hero = e!.isIntersecting && dark ? "dark" : "light"; }, { rootMargin: "0px 0px -92% 0px" });
    io.observe(el);
    return () => { io.disconnect(); delete document.body.dataset.hero; };
  }, [dark]);

  const step = (d: number) => { setReady(true); setI((k) => Math.min(list.length - 1, Math.max(0, k + d))); };
  const move = (e: PointerEvent) => {
    if (swipe.current !== null) { // au doigt : chaque glissement change d'heure
      const dx = e.clientX - swipe.current;
      if (Math.abs(dx) > 56) { step(dx < 0 ? 1 : -1); swipe.current = e.clientX; }
      return;
    }
    if (e.pointerType !== "mouse" || (moved.current += Math.abs(e.movementX)) < 60) return; // un geste, pas un frôlement
    const r = root.current!.getBoundingClientRect();
    setI(Math.min(list.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * list.length))));
  };

  return (
    <section ref={root} onPointerMove={move} onPointerDown={(e) => { if (e.pointerType !== "mouse" && !(e.target as Element).closest("input")) swipe.current = e.clientX; }} onPointerUp={() => { swipe.current = null; }} onPointerCancel={() => { swipe.current = null; }} aria-label="Accueil" className={`relative touch-pan-y h-[100svh] min-h-[36rem] overflow-hidden transition-colors duration-1000 ${dark ? "bg-[#2a2318] text-ivory" : "bg-[#d9d1c3] text-ink"}`}>
      {/* Mobile : le flacon entier, posé dans un prolongement flou de sa propre lumière */}
      {list.map((h, k) => (k === start || ready) && (
        <div key={h.slug} aria-hidden={k !== i} className={`absolute inset-0 transition-opacity duration-[1400ms] ease-atlas ${k === i ? "opacity-100" : "opacity-0"}`}>
          <Image src={`/images/heure-${h.slug}.jpg`} alt="" fill sizes="64px" className="scale-125 object-cover object-[0%_30%] blur-2xl wide:hidden" />
          <div className="absolute inset-x-0 top-[21svh] h-[52svh] tall:[mask-image:linear-gradient(transparent,#000_22%,#000_82%,transparent)] wide:inset-0 wide:h-full">
            <Image src={`/images/heure-${h.slug}.jpg`} alt={k === i ? `Flacon MAISON ATLAS ${h.name} posé sur la pierre, lumière de ${h.time}` : ""} fill priority={k === start} sizes="(max-aspect-ratio: 1/1) 93vh, (max-aspect-ratio: 16/9) 178vh, 100vw" quality={82} className="object-cover object-[96%_100%] wide:object-[69%_100%]" />
          </div>
        </div>
      ))}
      <div aria-hidden className={`absolute inset-0 bg-[linear-gradient(#14100aa6,#14100a40_30%,#14100a26_60%,#14100a99)] transition-opacity duration-1000 wide:bg-[linear-gradient(#14100a80,transparent_18%),linear-gradient(to_right,#14100aa6,#14100a66_38%,transparent_60%)] ${dark ? "opacity-100" : "opacity-0"}`} />
      <div className="wrap absolute inset-x-0 top-[12svh] wide:top-[20svh]">
        <h1 lang="en" className="max-w-[11ch] text-[clamp(2.6rem,5.6vw,6.2rem)] leading-[0.98] font-[230] text-balance">{slogan}</h1>
      </div>
      <div className="wrap absolute inset-x-0 bottom-5 wide:bottom-10">
        <div className="grid gap-5 wide:w-[min(46vw,38rem)] wide:gap-10">
          <div className="tall:order-2"><Link href="/collection" lang="en" className={`btn ${dark ? "!border-ivory !bg-ivory !text-ink" : ""}`}>{cta}</Link></div>
          <div>
            <p className="flex items-baseline justify-between gap-4" aria-live="polite">
              <span className="num text-4xl font-[230] wide:text-5xl">{cur.time}</span>
              <Link href={`/parfums/${cur.slug}`} className="link link-quiet">{cur.place}</Link>
            </p>
            <input type="range" className="meridien" min={0} max={list.length - 1} step={1} value={i} aria-label="Changer l'heure et la lumière" aria-valuetext={`${cur.time}, ${cur.place}`}
              onChange={(e) => { setReady(true); setI(Number(e.target.value)); }} />
          </div>
        </div>
      </div>
    </section>
  );
}
