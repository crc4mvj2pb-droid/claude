"use client";
import { useEffect, useRef, useState } from "react";
import data from "./film.json";

const film: { total: number; step: number; frames: number[] } = data;

type Chapter = { at: number; label: string; a: string; b: string; text: string };
/** `at` : première image du chapitre dans scripts/film.py. */
const CHAPTERS: Chapter[] = [
  { at: 0, label: "Le plan", a: "Du plan", b: "à la porte d'entrée", text: "Importez votre plan. Voyez la maison se construire, puis entrez." },
  { at: 22, label: "La maquette", a: "Il prend", b: "du volume", text: "Murs, étages, ouvertures : la maquette sort de la feuille, à l'échelle." },
  { at: 44, label: "Le terrain", a: "Elle prend", b: "racine", text: "Le terrain, les arbres, la lumière : la maquette quitte la table et passe en grandeur réelle." },
  { at: 60, label: "La structure", a: "Sous la peau,", b: "l'ossature", text: "Hauteurs, ouvertures et cloisons suivent votre dessin, mur par mur." },
  { at: 78, label: "Les murs", a: "Mur après mur,", b: "elle se construit", text: "Façades, menuiseries, toiture : essayez les matières jusqu'à trouver la vôtre." },
  { at: 108, label: "La maison", a: "Votre maison,", b: "ce soir", text: "Le jardin, le bassin, la lumière de sept heures. Tournez autour librement." },
  { at: 139, label: "L'entrée", a: "Entrez,", b: "c'est ouvert", text: "La baie coulisse. Vous marchez à hauteur d'œil." },
  { at: 158, label: "La cuisine", a: "Bienvenue", b: "chez vous", text: "Avancez de pièce en pièce, au rythme de votre défilement." },
  { at: 192, label: "Le séjour", a: "Le séjour,", b: "plein sud", text: "Vérifiez les volumes, le soleil et la vue avant le premier coup de pelle." },
  { at: 216, label: "La terrasse", a: "Et si c'était", b: "la vôtre ?", text: "Trois crédits offerts, sans carte bancaire." },
];
const LAST = film.total - 1, STEP = film.step;
for (const c of CHAPTERS) c.at *= STEP;
// Un seul plan, sans coupe : le défilement avance d'un pas régulier, un peu plus lent au départ, pour la maquette.
const M = 74 * STEP, A = 0.36;
const frameAt = (p: number) => (p < A ? (p / A) * M : M + ((p - A) / (1 - A)) * (LAST - M));
const progressAt = (f: number) => (f < M ? (f / M) * A : A + ((f - M) / (LAST - M)) * (1 - A));

/** Film Cycles piloté par le défilement, dessiné dans un canvas ; les images voisines sont fondues. */
export function Film({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), bar = useRef<HTMLElement>(null), [step, setStep] = useState(0);
  useEffect(() => {
    const el = root.current!, cv = canvas.current!, ctx = cv.getContext("2d", { alpha: false })!;
    const list = film.frames, dir = innerWidth < 900 ? "film-s" : "film";
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, images = new Map<number, HTMLImageElement>();
    const failed = new Set<number>(); let raf = 0, cur = -1, last = "", dead = false, fresh = 0;
    const load = (i: number) => new Promise<void>((ok) => { if (images.has(i) || dead) return ok(); const im = new Image(); im.decoding = "async"; im.src = `/images/${dir}/${String(i).padStart(3, "0")}.webp`; im.onload = () => { (im.decode?.() ?? Promise.resolve()).catch(() => {}).then(() => { images.set(i, im); fresh++; ok(); }); }; im.onerror = () => { failed.add(i); ok(); }; });
    // D'abord une image sur seize sur tout le film, puis le détail autour de la position : rien n'est chargé pour rien.
    const start = async () => {
      const coarse = [...new Set([0, ...list.filter((_, k) => k % 8 === 0), LAST])];
      for (let k = 0; k < coarse.length && !dead; k += 12) await Promise.all(coarse.slice(k, k + 12).map(load));
      while (!dead) {
        const f = frameAt(Math.max(0, cur)), want = list.filter((i) => !images.has(i) && !failed.has(i) && i > f - 40 && i < f + 110).sort((a, b) => Math.abs(a - f - 12) - Math.abs(b - f - 12)).slice(0, 16);
        // Les images lointaines quittent la mémoire ; le cache du navigateur les rendra si l'on revient en arrière.
        for (const i of images.keys()) if (Math.abs(i - f) > 170 && !coarse.includes(i)) images.delete(i);
        if (want.length) await Promise.all(want.map(load)); else await new Promise((ok) => setTimeout(ok, 120));
      }
    };
    const near = (f: number, d: 1 | -1) => { for (let i = d < 0 ? Math.floor(f) : Math.ceil(f); i >= 0 && i <= LAST; i += d) if (images.has(i)) return i; return -1; };
    const size = () => { const r = Math.min(devicePixelRatio, 1.5); cv.width = cv.clientWidth * r; cv.height = cv.clientHeight * r; last = ""; };
    const put = (im: HTMLImageElement, alpha: number) => { const W = cv.width, H = cv.height, z = Math.max(W / im.width, H / im.height), w = im.width * z, h = im.height * z; ctx.globalAlpha = alpha; ctx.drawImage(im, (W - w) / 2, (H - h) / 2, w, h); };
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const b = el.getBoundingClientRect();
      if (b.bottom < 0) return;
      const p = Math.min(1, Math.max(0, -b.top / (b.height - innerHeight)));
      cur = cur < 0 || calm ? p : cur + (p - cur) * 0.12;
      const f = frameAt(cur), i = near(f, -1), j = near(f, 1);
      setStep(CHAPTERS.reduce((s, q, k) => (f >= q.at - 0.5 ? k : s), 0));
      if (bar.current) bar.current.style.transform = `scaleX(${cur})`;
      const key = `${f.toFixed(2)}|${fresh}`;
      if (key === last || (i < 0 && j < 0)) return;
      last = key;
      const lo = i < 0 ? j : i, hi = j < 0 ? i : j;
      // Fondu réservé aux images voisines ; plus loin, il montrerait deux étapes à la fois.
      if (hi - lo <= 2) { put(images.get(lo)!, 1); if (hi !== lo) put(images.get(hi)!, (f - lo) / (hi - lo)); } else put(images.get(f - lo < hi - f ? lo : hi)!, 1);
      if (!cv.classList.contains("on")) cv.classList.add("on");
    };
    size(); addEventListener("resize", size); void start(); draw();
    return () => { dead = true; cancelAnimationFrame(raf); removeEventListener("resize", size); };
  }, []);
  const go = (k: number) => { const el = root.current!; scrollTo({ top: el.offsetTop + (el.offsetHeight - innerHeight) * Math.min(1, progressAt(Math.min(LAST, CHAPTERS[k].at + (k ? 6 * STEP : 0)))), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return (
    <section ref={root} className="film on-dark" id="transformation" aria-label="Du plan à la maison">
      <div className="film-stage">
        <picture><img src="/images/film/000.webp" alt="Plan de maison posé sur une table à dessin" fetchPriority="high" /></picture>
        <canvas ref={canvas} aria-hidden="true" />
        <ol className="film-text">{CHAPTERS.map((c, k) => { const T = k ? "h2" : "h1"; return <li key={c.label} className={k === step ? "on" : ""} inert={k !== step}><T>{c.a} <em>{c.b}</em></T><p>{c.text}</p>{(k === 0 || k === CHAPTERS.length - 1) && children}</li>; })}</ol>
        <nav className="film-rail" aria-label="Chapitres du film">{CHAPTERS.map((c, k) => <button key={c.label} type="button" aria-current={k === step ? "step" : undefined} onClick={() => go(k)}><span>{c.label}</span></button>)}</nav>
        <p className={step === 0 ? "film-hint on" : "film-hint"} aria-hidden="true">Défilez pour construire</p>
        <i ref={bar} className="film-bar" aria-hidden="true" />
      </div>
    </section>
  );
}
