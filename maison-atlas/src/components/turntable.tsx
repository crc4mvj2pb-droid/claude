"use client";
import Image from "next/image";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useMotionValueEvent, type MotionValue } from "motion/react";

/** Angles réellement rendus (studio/turntable.py) : 2° autour de la face avant, 9° ailleurs. */
export const ANGLES = [...Array.from({ length: 10 }, (_, i) => i * 2), ...Array.from({ length: 35 }, (_, i) => 27 + i * 9), ...Array.from({ length: 9 }, (_, i) => 342 + i * 2)];
const W = 720, H = 600;
const SETS = { s: { w: W / 2, h: H / 2, per: 54, cols: 9 }, l: { w: W, h: H, per: 9, cols: 3 } } as const;
type Set = keyof typeof SETS;

const cache = new Map<string, Promise<HTMLImageElement>>();
function sheet(url: string) {
  let p = cache.get(url);
  if (!p) {
    p = new Promise((ok, ko) => { const i = new window.Image(); i.decoding = "async"; i.onload = () => i.decode().then(() => ok(i), () => ok(i)); i.onerror = ko; i.src = url; });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}
export function loadFrames(slug: string, set: Set) {
  const n = Math.ceil(ANGLES.length / SETS[set].per);
  return Promise.all(Array.from({ length: n }, (_, i) => sheet(`/flacons/${slug}-${set}${i}.webp`)));
}

type Props = { slug: string; angle: MotionValue<number>; set?: Set; load?: boolean; alt: string; priority?: boolean; sizes: string; className?: string; /** image déjà affichée ailleurs, montrée le temps que la bonne taille arrive */ seed?: HTMLImageElement | null };

/**
 * Flacon photoréaliste qui tourne : 54 vues d'un même modèle 3D, calculées en lancer de rayons.
 * Au repos, une image haute définition ; dès que l'angle bouge, le canvas prend le relais.
 */
export function Turntable({ slug, angle, set = "s", load = false, alt, priority, sizes, className = "", seed }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), still = useRef<HTMLDivElement>(null);
  const sheets = useRef<HTMLImageElement[] | null>(null), ready = useRef(false);

  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);

  const draw = (deg: number, settled = false) => {
    const c = canvas.current, s = sheets.current, st = still.current;
    if (!c || !st) return;
    const a = ((deg % 360) + 360) % 360, front = a < 0.4 || a > 359.6;
    if ((front || !s) && seed?.naturalWidth && !ready.current) { // la bonne taille n'est pas encore là : on recopie l'image déjà à l'écran
      if (c.width !== W) { c.width = W; c.height = H; }
      const x = c.getContext("2d"); x?.clearRect(0, 0, W, H); x?.drawImage(seed, 0, 0, W, H); c.style.opacity = "1"; st.style.opacity = "0"; return;
    }
    if (front || !s) { st.style.opacity = "1"; c.style.opacity = "0"; return; }
    const g = SETS[set], ctx = c.getContext("2d");
    if (!ctx) return;
    if (c.width !== g.w) { c.width = g.w; c.height = g.h; }
    let i = ANGLES.length - 1;
    while (ANGLES[i]! > a) i--;
    const next = i + 1 < ANGLES.length ? ANGLES[i + 1]! : 360, f = (a - ANGLES[i]!) / (next - ANGLES[i]!);
    const put = (k: number, alpha: number) => {
      const n = k % ANGLES.length, im = s[Math.floor(n / g.per)]!, q = n % g.per;
      ctx.globalAlpha = alpha; ctx.drawImage(im, (q % g.cols) * g.w, Math.floor(q / g.cols) * g.h, g.w, g.h, 0, 0, g.w, g.h);
    };
    ctx.globalCompositeOperation = "source-over"; ctx.clearRect(0, 0, g.w, g.h);
    if (next - ANGLES[i]! <= 2 && !settled) { ctx.globalCompositeOperation = "lighter"; put(i, 1 - f); put(i + 1, f); } // interpolation linéaire exacte
    else put(f < 0.5 ? i : i + 1, 1);
    c.style.opacity = "1"; st.style.opacity = "0";
  };

  // À l'arrêt, une seule vue nette : le fondu entre deux vues ne sert qu'au mouvement.
  useMotionValueEvent(angle, "change", (v) => { draw(v); clearTimeout(rest.current); rest.current = setTimeout(() => draw(angle.get(), true), 90); });
  useEffect(() => () => clearTimeout(rest.current), []);
  useLayoutEffect(() => { if (seed) draw(angle.get()); }); // avant le premier affichage
  useEffect(() => {
    if (!load) return;
    let on = true;
    loadFrames(slug, set).then((s) => { if (on) { sheets.current = s; draw(angle.get()); } }, () => {});
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, slug, set]);

  return (
    <div className={`relative aspect-[6/5] ${className}`}>
      <div ref={still} className="absolute inset-0"><Image src={`/flacons/${slug}.webp`} alt={alt} fill sizes={sizes} quality={82} priority={priority} draggable={false} onLoad={() => { ready.current = true; draw(angle.get()); }} /></div>
      <canvas ref={canvas} aria-hidden className="absolute inset-0 h-full w-full opacity-0" />
    </div>
  );
}
