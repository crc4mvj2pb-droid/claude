"use client";
import { animate, useMotionValue, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { world, worldVars } from "@/lib/worlds";
import { RevealPhoto } from "./reveal";
import { loadFrames, Turntable } from "./turntable";

export type Actor = { slug: string; name: string; refNo: string; time: string; place: string; atmosphere: string; image: string };
type Api = {
  /** Lance l'entrée dans l'univers d'un parfum depuis la position actuelle de son flacon. */
  enter: (a: Actor, from: DOMRect, angle?: number, shown?: HTMLImageElement | null) => void;
  /** La fiche produit signale où le flacon doit se poser. */
  land: (slug: string, el: HTMLElement | null) => void;
  playing: string | null;
};
const Ctx = createContext<Api>({ enter: () => {}, land: () => {}, playing: null });
export const useStage = () => useContext(Ctx);

const EASE = [0.62, 0, 0.12, 1] as const;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function StageProvider({ children }: { children: ReactNode }) {
  const router = useRouter(), still = useReducedMotion();
  const [actor, setActor] = useState<Actor | null>(null);
  const [cue, setCue] = useState({ place: false, words: false, leaving: false });
  const x = useMotionValue(0), y = useMotionValue(0), scale = useMotionValue(1), angle = useMotionValue(0);
  const box = useRef({ w: 300, h: 250 }), seed = useRef<HTMLImageElement | null>(null);
  const node = useRef<HTMLDivElement>(null), veil = useRef<HTMLDivElement>(null);
  const targets = useRef(new Map<string, HTMLElement>());
  const skip = useRef(false), busy = useRef(false);

  const land = useCallback((slug: string, el: HTMLElement | null) => { if (el) targets.current.set(slug, el); else targets.current.delete(slug); }, []);

  useEffect(() => {
    const put = () => { if (node.current) node.current.style.transform = `translate3d(${x.get()}px,${y.get()}px,0) scale(${scale.get()})`; };
    const un = [x, y, scale].map((m) => m.on("change", put));
    return () => un.forEach((u) => u());
  }, [x, y, scale]);

  const enter = useCallback((a: Actor, from: DOMRect, start = 0, shown: HTMLImageElement | null = null) => {
    const href = `/parfums/${a.slug}`;
    if (still) { router.push(href); return; }
    if (busy.current) return;
    busy.current = true; skip.current = false;
    router.prefetch(href);
    void loadFrames(a.slug, "l").catch(() => {});
    const w = Math.min(window.innerHeight * 0.74, window.innerWidth * 0.88), h = (w * 5) / 6;
    box.current = { w, h }; seed.current = shown;
    x.jump(from.left); y.jump(from.top); scale.jump(from.width / w); angle.jump(start);
    targets.current.delete(a.slug);
    setCue({ place: false, words: false, leaving: false });
    setActor(a);
    document.documentElement.style.overflow = "clip";

    void (async () => {
      await wait(20);
      if (node.current) node.current.style.transform = `translate3d(${from.left}px,${from.top}px,0) scale(${from.width / w})`;
      const cx = (window.innerWidth - w) / 2, cy = (window.innerHeight - h) / 2;
      // 1–3. le flacon vient au centre, grandit et tourne sur lui-même
      const t = { duration: 1.25, ease: EASE };
      const moves = [animate(x, cx, t), animate(y, cy, t), animate(scale, 1, t), animate(angle, 360, { duration: 2.3, ease: [0.5, 0, 0.1, 1] })];
      if (veil.current) animate(veil.current, { opacity: [0, 1] }, { duration: 0.55, ease: "easeOut" });
      const pause = async (ms: number) => { const end = performance.now() + ms; while (performance.now() < end && !skip.current) await wait(30); };
      await pause(420);
      const photo = veil.current?.querySelector("img"), late = performance.now() + 2500; // sur un réseau lent, le lieu attend son image
      while (photo && !(photo.complete && photo.naturalWidth) && performance.now() < late && !skip.current) await wait(40);
      setCue((c) => ({ ...c, place: true })); // 4. le lieu apparaît
      await wait(160); router.push(href);
      await pause(520); setCue((c) => ({ ...c, words: true })); // 5. nom, heure, atmosphère
      await pause(1750);
      const limit = performance.now() + 7000;
      while (!targets.current.get(a.slug) && performance.now() < limit) await wait(40);
      await wait(60);
      if (skip.current) moves[3]!.complete();
      // 6. le flacon se pose dans la fiche
      const el = targets.current.get(a.slug);
      setCue((c) => ({ ...c, words: false, leaving: true }));
      if (el) {
        window.scrollTo(0, 0);
        const r = el.getBoundingClientRect(), o = { duration: 1.05, ease: EASE };
        if (veil.current) animate(veil.current, { opacity: 0 }, { duration: 0.9, delay: 0.12, ease: "easeInOut" });
        await Promise.all([animate(x, r.left, o), animate(y, r.top, o), animate(scale, r.width / w, o)]);
      } else if (veil.current) await animate(veil.current, { opacity: 0 }, { duration: 0.4 });
      document.documentElement.style.overflow = "";
      busy.current = false;
      setActor(null);
    })();
  }, [angle, router, scale, still, x, y]);

  useEffect(() => {
    if (!actor) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") skip.current = true; };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [actor]);

  const api = useMemo(() => ({ enter, land, playing: actor?.slug ?? null }), [enter, land, actor]);
  const w = actor ? world(actor.slug) : null;
  return (
    <Ctx.Provider value={api}>
      {children}
      {actor && w && (
        <div className="fixed inset-0 z-[90] overflow-hidden" style={worldVars(w)} onClick={() => { skip.current = true; }} data-stage={actor.slug}>
          <div ref={veil} className="absolute inset-0 opacity-0">
            <div className="absolute inset-0 bg-bg" />
            <RevealPhoto on={cue.place} src={actor.image} alt="" kind={w.reveal} sizes="100vw">
              <div className="absolute inset-0" style={{ background: `linear-gradient(to top, ${w.bg}e6, ${w.bg}33 45%, ${w.bg}66)` }} />
            </RevealPhoto>
          </div>
          <div ref={node} className="absolute top-0 left-0 origin-top-left will-change-transform" style={{ width: box.current.w, height: box.current.h }}>
            <Turntable slug={actor.slug} angle={angle} set="l" load alt="" sizes="74vh" priority seed={seed.current} />
          </div>
          <div className={`wrap pointer-events-none absolute inset-x-0 bottom-[max(2rem,5vh)] flex items-end justify-between gap-6 text-fg transition-[opacity,translate] duration-700 ${cue.words ? "opacity-100" : "translate-y-4 opacity-0"}`} role="status">
            <p className="city text-[clamp(3rem,11vw,10rem)]">{actor.name}</p>
            <p className="max-w-64 pb-2 text-right"><span className="num block text-2xl font-light">{actor.time}</span>{actor.atmosphere}</p>
          </div>
          <button type="button" className="link link-quiet absolute top-6 right-6 text-fg/80">Passer</button>
        </div>
      )}
    </Ctx.Provider>
  );
}

/** Attributs d'un lien qui ouvre un parfum par la transition (et reste un vrai lien : nouvel onglet, clavier, sans JavaScript). */
export function useEnter(a: Actor, bottle: RefObject<HTMLElement | null>, angle?: { get(): number }) {
  const { enter } = useStage();
  return (e: MouseEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0 || !bottle.current) return;
    e.preventDefault();
    const img = bottle.current.querySelector<HTMLImageElement>('[aria-hidden="false"] img') ?? bottle.current.querySelector("img");
    enter(a, bottle.current.getBoundingClientRect(), angle?.get() ?? 0, img);
  };
}
