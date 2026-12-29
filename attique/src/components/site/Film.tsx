"use client";
import { useEffect, useRef, useState } from "react";
import data from "./film.json";

const film: { total: number; cut: number; frames: number[]; portrait: number[] } = data;

type Chapter = { at: number; label: string; a: string; b: string; text: string };
/** `at` : première image du chapitre dans scripts/film.py. */
const CHAPTERS: Chapter[] = [
  { at: 0, label: "Le plan", a: "Du plan", b: "à la porte d'entrée", text: "Importez votre plan. Voyez la maison se construire, puis entrez." },
  { at: 26, label: "Le terrain", a: "Posée sur", b: "votre terrain", text: "Le tracé passe à l'échelle réelle : chaque mur garde sa place et son épaisseur." },
  { at: 43, label: "La structure", a: "Les niveaux", b: "s'élèvent", text: "Un plan par étage. Hauteurs, ouvertures et cloisons suivent votre dessin." },
  { at: 77, label: "Les murs", a: "Fermée,", b: "couverte", text: "Façades, menuiseries, toiture : essayez les matières jusqu'à trouver la vôtre." },
  { at: 98, label: "La maison", a: "Votre maison,", b: "ce soir", text: "Le terrain, le bassin, la lumière de sept heures. Tournez autour librement." },
  { at: 120, label: "La cuisine", a: "Bienvenue", b: "chez vous", text: "Passez la baie et marchez à hauteur d'œil, de pièce en pièce." },
  { at: 145, label: "Le séjour", a: "Le séjour,", b: "plein sud", text: "Vérifiez les volumes, le soleil et la vue avant le premier coup de pelle." },
  { at: 160, label: "La terrasse", a: "Et si c'était", b: "la vôtre ?", text: "Trois crédits offerts, sans carte bancaire." },
];
const LAST = film.total - 1, CUT = film.cut;
// Le passage de la table au terrain est un fondu : on lui réserve une part du défilement.
const A = 0.14, B = 0.175;
const frameAt = (p: number) => (p < A ? (p / A) * (CUT - 1) : p < B ? CUT - 1 + (p - A) / (B - A) : CUT + ((p - B) / (1 - B)) * (LAST - CUT));
const progressAt = (f: number) => (f < CUT ? (f / (CUT - 1)) * A : B + ((f - CUT) / (LAST - CUT)) * (1 - B));

/** Film Cycles piloté par le défilement, dessiné dans un canvas ; les images voisines sont fondues. */
export function Film({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), bar = useRef<HTMLElement>(null), [step, setStep] = useState(0);
  useEffect(() => {
    const el = root.current!, cv = canvas.current!, ctx = cv.getContext("2d", { alpha: false })!;
    const tall = innerHeight > innerWidth && film.portrait.length > 0, list = tall ? film.portrait : film.frames, dir = tall ? "film-p" : innerWidth < 900 ? "film-s" : "film";
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, images = new Map<number, HTMLImageElement>();
    let raf = 0, cur = -1, last = "", dead = false, fresh = 0;
    const load = (i: number) => new Promise<void>((ok) => { if (images.has(i) || dead) return ok(); const im = new Image(); im.decoding = "async"; im.src = `/images/${dir}/${String(i).padStart(3, "0")}.webp`; im.onload = () => { (im.decode?.() ?? Promise.resolve()).catch(() => {}).then(() => { images.set(i, im); fresh++; ok(); }); }; im.onerror = () => ok(); });
    const start = async () => {
      // Le film est utilisable avec une image sur huit, puis il s'affine.
      const order = [...new Set([0, ...[8, 4, 2, 1].flatMap((s) => list.filter((_, k) => k % s === 0)), LAST])];
      for (let k = 0; k < order.length && !dead; k += 8) await Promise.all(order.slice(k, k + 8).map(load));
    };
    const near = (f: number, d: 1 | -1) => { for (let i = d < 0 ? Math.floor(f) : Math.ceil(f); i >= 0 && i <= LAST; i += d) if (images.has(i)) return i; return -1; };
    const size = () => { const r = Math.min(devicePixelRatio, 1.5); cv.width = cv.clientWidth * r; cv.height = cv.clientHeight * r; last = ""; };
    const put = (im: HTMLImageElement, alpha: number) => { const W = cv.width, H = cv.height, z = Math.max(W / im.width, H / im.height), w = im.width * z, h = im.height * z; ctx.globalAlpha = alpha; ctx.drawImage(im, (W - w) / 2, (H - h) / 2, w, h); };
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const b = el.getBoundingClientRect();
      if (b.bottom < 0) return;
      const p = Math.min(1, Math.max(0, -b.top / (b.height - innerHeight)));
      cur = cur < 0 || calm ? p : cur + (p - cur) * 0.14;
      const f = frameAt(cur), i = near(f, -1), j = near(f, 1);
      setStep(CHAPTERS.reduce((s, q, k) => (f >= q.at - 0.5 ? k : s), 0));
      if (bar.current) bar.current.style.transform = `scaleX(${cur})`;
      const key = `${f.toFixed(2)}|${fresh}`;
      if (key === last || (i < 0 && j < 0)) return;
      last = key;
      const lo = i < 0 ? j : i, hi = j < 0 ? i : j;
      put(images.get(lo)!, 1);
      if (hi !== lo) put(images.get(hi)!, (f - lo) / (hi - lo));
      if (!cv.classList.contains("on")) cv.classList.add("on");
    };
    size(); addEventListener("resize", size); void start(); draw();
    return () => { dead = true; cancelAnimationFrame(raf); removeEventListener("resize", size); };
  }, []);
  const go = (k: number) => { const el = root.current!; scrollTo({ top: el.offsetTop + (el.offsetHeight - innerHeight) * Math.min(1, progressAt(Math.min(LAST, CHAPTERS[k].at + (k ? 6 : 0)))), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return (
    <section ref={root} className="film on-dark" id="transformation" aria-label="Du plan à la maison">
      <div className="film-stage">
        <picture>{film.portrait.length > 0 && <source media="(orientation: portrait)" srcSet="/images/film-p/000.webp" />}<img src="/images/film/000.webp" alt="Plan de maison posé sur une table à dessin" fetchPriority="high" /></picture>
        <canvas ref={canvas} aria-hidden="true" />
        <ol className="film-text">{CHAPTERS.map((c, k) => { const T = k ? "h2" : "h1"; return <li key={c.label} className={k === step ? "on" : ""} inert={k !== step}><T>{c.a} <em>{c.b}</em></T><p>{c.text}</p>{(k === 0 || k === CHAPTERS.length - 1) && children}</li>; })}</ol>
        <nav className="film-rail" aria-label="Chapitres du film">{CHAPTERS.map((c, k) => <button key={c.label} type="button" aria-current={k === step ? "step" : undefined} onClick={() => go(k)}><span>{c.label}</span></button>)}</nav>
        <p className={step === 0 ? "film-hint on" : "film-hint"} aria-hidden="true">Défilez pour construire</p>
        <i ref={bar} className="film-bar" aria-hidden="true" />
      </div>
    </section>
  );
}
