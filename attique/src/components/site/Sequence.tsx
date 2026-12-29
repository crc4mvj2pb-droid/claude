"use client";
import { useEffect, useRef, useState } from "react";

const COUNT = 56;
const STEPS = [
  { at: 0, title: "Tout part du plan", text: "Un PDF, une photo du papier, un export d'architecte. Les murs, les portes et les fenêtres sont relevés sur votre dessin." },
  { at: 0.2, title: "Les murs montent", text: "Chaque mur garde sa place, son épaisseur et ses ouvertures. Les pièces prennent leurs proportions réelles." },
  { at: 0.46, title: "Les étages se posent", text: "Un plan par niveau, puis la toiture. Hauteurs, pentes et débords se règlent ensuite librement." },
  { at: 0.8, title: "La lumière s'allume", text: "Matières, terrain, soleil : vous découvrez la maison telle qu'elle pourrait être un soir d'été." },
];

/** 56 rendus Cycles défilés au scroll, dessinés dans un canvas. */
export function Sequence() {
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), [step, setStep] = useState(0);
  useEffect(() => {
    const el = root.current!, cv = canvas.current!, ctx = cv.getContext("2d", { alpha: false })!;
    const small = innerWidth < 760, frames: (HTMLImageElement | undefined)[] = new Array(COUNT), dir = small ? "seq-s" : "seq";
    let raf = 0, shown = -1, cur = 0, started = false, dead = false;
    const load = (i: number) => new Promise<void>((ok) => { if (frames[i] || dead) return ok(); const im = new Image(); im.decoding = "async"; im.src = `/images/${dir}/${String(i).padStart(3, "0")}.webp`; im.onload = () => { frames[i] = im; shown = -1; ok(); }; im.onerror = () => ok(); });
    const start = async () => {
      if (started) return; started = true;
      // D'abord une image sur sept : la séquence est utilisable tout de suite, puis elle s'affine.
      const order = [...new Set([0, ...[7, 3, 1].flatMap((s) => Array.from({ length: Math.ceil(COUNT / s) }, (_, k) => k * s)), COUNT - 1])];
      for (let k = 0; k < order.length && !dead; k += 6) await Promise.all(order.slice(k, k + 6).map(load));
    };
    const nearest = (i: number) => { for (let d = 0; d < COUNT; d++) { if (frames[i - d]) return i - d; if (frames[i + d]) return i + d; } return -1; };
    const size = () => { const r = Math.min(devicePixelRatio, 1.75); cv.width = cv.clientWidth * r; cv.height = cv.clientHeight * r; shown = -1; };
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const b = el.getBoundingClientRect();
      if (b.top > innerHeight * 2.5 || b.bottom < 0) return;
      void start();
      const p = Math.min(1, Math.max(0, -b.top / (b.height - innerHeight)));
      cur += (p - cur) * 0.16;
      const i = nearest(Math.min(COUNT - 1, Math.round(cur * 1.04 * (COUNT - 1))));
      setStep(STEPS.reduce((s, q, k) => (cur >= q.at - 0.02 ? k : s), 0));
      if (i < 0 || i === shown) return;
      shown = i;
      const im = frames[i]!, W = cv.width, H = cv.height, tall = W / H < 1;
      // En portrait, le plan reste entier au début puis le cadre se resserre sur la maison.
      const fill = Math.max(W / im.width, H / im.height), fit = W / im.width, z = tall ? fit * 1.35 + (fill - fit * 1.35) * Math.max(0, (cur - 0.45) / 0.4 > 1 ? 1 : Math.max(0, (cur - 0.45) / 0.4)) : fill;
      const w = im.width * z, h = im.height * z;
      ctx.fillStyle = "#01385c"; ctx.fillRect(0, 0, W, H);
      ctx.drawImage(im, (W - w) * (tall ? 0.46 : 0.5), (H - h) * (tall && z < fill ? 0.36 : 0.5), w, h);
    };
    size(); addEventListener("resize", size); draw();
    return () => { dead = true; cancelAnimationFrame(raf); removeEventListener("resize", size); };
  }, []);
  return (
    <section ref={root} className="seq on-dark" id="transformation" aria-label="Du plan à la maison">
      <div className="seq-stage"><canvas ref={canvas} aria-hidden="true" /><ol className="seq-steps">{STEPS.map((s, i) => <li key={s.title} className={i === step ? "on" : ""}><h2>{s.title}</h2><p>{s.text}</p></li>)}</ol></div>
    </section>
  );
}
