"use client";
import { useEffect, useRef, useState } from "react";
import data from "./film.json";

const film: { total: number; step: number; v: string; pace: number[]; frames: number[] } = data;
const LAST = film.total - 1, STEP = film.step;

type Chapter = { at: number; label: string; a: string; b: string; text: string };
/** `at` : image de scripts/film.py où le chapitre commence. Les titres vivent entre deux repères, au rythme du défilement. */
const CHAPTERS: Chapter[] = ([
  { at: 0, label: "Le plan", a: "Du plan", b: "à la porte d'entrée", text: "Importez votre plan. Défilez : la maison se construit, puis vous y entrez." },
  { at: 12, label: "La maquette", a: "Il prend", b: "du volume", text: "Murs, étages, ouvertures : la maquette sort de la feuille, à l'échelle." },
  { at: 28, label: "Le terrain", a: "Elle prend", b: "racine", text: "Le terrain, les arbres, la lumière : la maquette quitte la table et passe en grandeur réelle." },
  { at: 39, label: "La structure", a: "Sous la peau,", b: "l'ossature", text: "Hauteurs, ouvertures et cloisons suivent votre dessin, mur par mur." },
  { at: 53, label: "Les murs", a: "Mur après mur,", b: "elle se construit", text: "Façades, menuiseries, toiture : essayez les matières jusqu'à trouver la vôtre." },
  { at: 75, label: "La maison", a: "Votre maison,", b: "ce soir", text: "Le jardin, le bassin, la lumière de sept heures. Faites-en le tour." },
  { at: 94, label: "L'entrée", a: "Entrez,", b: "c'est ouvert", text: "La baie coulisse. Vous marchez à hauteur d'œil." },
  { at: 110, label: "La cuisine", a: "Bienvenue", b: "chez vous", text: "Avancez de pièce en pièce, à votre rythme." },
  { at: 126, label: "Le séjour", a: "Le séjour,", b: "plein sud", text: "Vérifiez les volumes, le soleil et la vue avant le premier coup de pelle." },
  { at: 141, label: "La terrasse", a: "Dehors,", b: "la soirée commence", text: "Le bassin, les transats, la lisière : tout est à sa place." },
  { at: 158, label: "La vôtre", a: "Et si c'était", b: "la vôtre ?", text: "Partez d'un plan, d'un modèle 3D ou d'un croquis. Trois crédits offerts, sans carte bancaire." },
] satisfies Chapter[]).map((c) => ({ ...c, at: c.at * film.step }));
const END = CHAPTERS.length - 1;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
// Le film occupe tout le défilement, sauf un court temps d'arrêt au début et à la fin pour lire.
const HEAD = 0.012, TAIL = 0.965;
// Rythme mesuré sur les images (scripts/film-images.ts) : courbe monotone et sans cassure entre les repères.
const KNOTS = film.pace.length - 1, slope = film.pace.map((_, i, a) => { const l = i ? a[i] - a[i - 1] : a[1] - a[0], r = i < KNOTS ? a[i + 1] - a[i] : l; return (2 * l * r) / (l + r); });
const along = (x: number) => {
  const q = clamp(x) * KNOTS, i = Math.min(KNOTS - 1, Math.floor(q)), t = q - i, a = film.pace;
  return a[i] * (1 + 2 * t) * (1 - t) ** 2 + slope[i] * t * (1 - t) ** 2 + a[i + 1] * t * t * (3 - 2 * t) + slope[i + 1] * t * t * (t - 1);
};
const back = (f: number) => { let a = 0, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (along(m) < f) a = m; else b = m; } return b; };
const SPRING = 15;
const frameAt = (p: number) => along((p - HEAD) / (TAIL - HEAD));
const progressAt = (f: number) => HEAD + back(f) * (TAIL - HEAD);

/**
 * Lecteur du film. Chaque position de défilement correspond à une vue, et une seule : rien n'est fondu.
 * Les fichiers sont chargés du plus large au plus fin ; seules les vues proches de la position sont décodées, hors du fil principal.
 */
function player(cv: HTMLCanvasElement, dir: string) {
  const ctx = cv.getContext("2d", { alpha: false })!, list = film.frames, index = new Map(list.map((n, k) => [n, k]));
  const blobs = new Map<number, Blob>(), shots = new Map<number, ImageBitmap>(), busy = new Set<number>(), bad = new Set<number>(), abort = new AbortController();
  const COARSE = 48, NEAR = 24, REACH = 260, LINES = 16; // en rangs de la liste ; téléchargements en parallèle
  let want = 0, way = 1, shown = -1, loading = 0, dead = false;
  const near = (f: number) => { let a = 0, b = list.length - 1; while (a < b) { const m = (a + b) >> 1; if (list[m] < f) a = m + 1; else b = m; } return a && f - list[a - 1] < list[a] - f ? a - 1 : a; };
  let memo = [-1, 0]; const at = (f: number) => (memo[0] === f ? memo[1] : (memo = [f, near(f)])[1]);
  const keep = (n: number) => { const k = index.get(n)!; return k % COARSE === 0 || k === list.length - 1 || (k % 12 === 0 && Math.abs(k - at(want)) <= 120) || Math.abs(k - at(want)) <= NEAR * 1.6; };
  // Les vues sont plus serrées du plan à la maison que pendant la visite : on raisonne en rangs, pas en numéros.
  const decode = async (n: number) => {
    if (busy.has(n) || shots.has(n)) return; busy.add(n);
    try { const b = await createImageBitmap(blobs.get(n)!); if (dead) b.close(); else { shots.set(n, b); paint(); } } catch { bad.add(n); }
    busy.delete(n);
  };
  // Débit mesuré sur les deux dernières secondes : s'il ne suit pas, on charge la version légère, puis la pleine taille à l'arrêt.
  const seen: [number, number][] = [], light = new Set<number>(); let small = dir === "film-s", since = performance.now(), rest = 0;
  const gauge = (bytes: number) => {
    const t = performance.now(); seen.push([t, bytes]); while (t - seen[0][0] > 2000) seen.shift();
    if (t - since < 700 || loading < LINES / 2) return;
    const rate = seen.reduce((a, x) => a + x[1], 0) / Math.min(2000, t - since) / 1000; // Mo/s
    small = dir === "film-s" || (small ? rate < 5 : rate < 3.2);
  };
  const get = async (n: number, d: string) => { const r = await fetch(`/images/${d}/${String(n).padStart(4, "0")}.webp?v=${film.v}`, { signal: abort.signal }); if (!r.ok) throw 0; return r.blob(); };
  const fetchOne = async (n: number) => {
    if (!loading) { since = performance.now(); seen.length = 0; }
    const d = small ? "film-s" : dir; loading++; busy.add(n);
    try { const b = await get(n, d); blobs.set(n, b); gauge(b.size); if (d !== dir) light.add(n); } catch { bad.add(n); }
    loading--; busy.delete(n); if (!dead) { if (keep(n)) void decode(n); pump(); }
  };
  const sharpen = async (n: number) => {
    if (dead || n !== want || !light.has(n) || busy.has(n)) return; busy.add(n);
    try { const b = await get(n, dir), im = await createImageBitmap(b); blobs.set(n, b); light.delete(n); if (dead) im.close(); else { shots.get(n)?.close(); shots.set(n, im); if (shown === n) shown = -1; paint(); } } catch {}
    busy.delete(n);
  };
  // Ordre de chargement : la vue demandée, la trame large, puis de plus en plus fin autour de la position, dans le sens du mouvement.
  const rank = (n: number) => {
    const k = index.get(n)!, d = (k - at(want)) * way, dist = d < 0 ? -d * 1.8 : d;
    return dist < 5 ? dist : k % COARSE === 0 ? 5 + dist / 60 : k % 12 === 0 ? 9 + dist / 12 : k % 4 === 0 ? 14 + dist / 5 : 30 + dist / 3;
  };
  const pump = () => {
    if (dead || loading >= LINES) return;
    const todo = list.filter((n) => !blobs.has(n) && !busy.has(n) && !bad.has(n) && (index.get(n)! % 4 === 0 || Math.abs(index.get(n)! - at(want)) < REACH)).sort((a, b) => rank(a) - rank(b)).slice(0, LINES - loading);
    for (const n of todo) void fetchOne(n);
  };
  const paint = () => {
    let best = -1; for (const n of shots.keys()) if (best < 0 || Math.abs(n - want) < Math.abs(best - want)) best = n;
    if (best < 0 || best === shown) return;
    // Une vue qui arrive en retard ne fait jamais repartir le film en arrière.
    if (shown >= 0 && (best - shown) * way < 0 && (want - shown) * way >= 0) return;
    const im = shots.get(best)!, W = cv.width, H = cv.height, z = Math.max(W / im.width, H / im.height), w = im.width * z, h = im.height * z;
    ctx.drawImage(im, (W - w) / 2, (H - h) / 2, w, h); shown = best; cv.dataset.frame = String(best); cv.classList.add("on");
  };
  let last = -1;
  return {
    seek(f: number) {
      const n = list[near(f)]; if (n === last) return;
      way = n >= last ? 1 : -1; last = want = n; clearTimeout(rest); rest = window.setTimeout(() => void sharpen(n), 220);
      paint();
      const c = at(n);
      for (let i = 0; i <= NEAR; i++) for (const q of i ? [list[c + i * way], i <= NEAR / 2 ? list[c - i * way] : undefined] : [list[c]]) if (q !== undefined && blobs.has(q)) void decode(q);
      for (const [q, b] of shots) if (!keep(q) && q !== shown) { b.close(); shots.delete(q); }
      pump();
    },
    size() { const r = Math.min(devicePixelRatio, 1.5); cv.width = Math.round(cv.clientWidth * r); cv.height = Math.round(cv.clientHeight * r); shown = -1; paint(); },
    stop() { dead = true; clearTimeout(rest); abort.abort(); for (const b of shots.values()) b.close(); shots.clear(); blobs.clear(); },
  };
}

export function Film({ children, end }: { children: React.ReactNode; end: React.ReactNode }) {
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), texts = useRef<HTMLOListElement>(null), marks = useRef<HTMLElement>(null), [step, setStep] = useState(0);
  useEffect(() => {
    const el = root.current!, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const film = player(canvas.current!, innerWidth < 900 ? "film-s" : "film"), items = [...texts.current!.children] as HTMLElement[];
    let raf = 0, cur = -1, speed = 0, then = performance.now();
    const text = (f: number) => items.forEach((li, k) => {
      // Entrée et sortie des titres liées à la position : chaque ligne glisse derrière son cache, dans les deux sens.
      const a = CHAPTERS[k].at, b = k < END ? CHAPTERS[k + 1].at : Infinity, len = Math.min(7 * STEP, (Math.min(b, LAST) - a) * 0.34);
      const on = k === 0 ? 1 : (f - a) / len, off = b === Infinity ? 0 : (f - (b - len)) / len;
      li.style.visibility = on <= 0 || off >= 1 ? "hidden" : "visible";
      [...li.children].forEach((c, i) => (c as HTMLElement).style.setProperty("--y", String(1 - ease(on * 1.5 - i * 0.2) - ease(off * 1.5 - i * 0.15))));
    });
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const b = el.getBoundingClientRect(), dt = Math.min(0.1, (now - then) / 1000); then = now;
      if (b.bottom < -innerHeight) return;
      const p = clamp(-b.top / (b.height - innerHeight));
      // La caméra a une masse : ressort amorti juste ce qu'il faut, elle part et s'arrête sans à-coup ni rebond.
      if (cur < 0 || calm || (Math.abs(p - cur) < 0.00002 && Math.abs(speed) < 0.0002)) { cur = p; speed = 0; }
      else { const gap = cur - p, k = Math.exp(-SPRING * dt), push = (speed + SPRING * gap) * dt; cur = p + (gap + push) * k; speed = (speed - SPRING * push) * k; }
      const f = frameAt(cur);
      film.seek(f); text(f);
      marks.current!.style.setProperty("--p", String(clamp((cur - HEAD) / (TAIL - HEAD))));
      setStep(CHAPTERS.reduce((s, c, k) => (f >= c.at ? k : s), 0));
    };
    film.size(); const size = () => film.size(); addEventListener("resize", size); raf = requestAnimationFrame(tick);
    return () => { film.stop(); cancelAnimationFrame(raf); removeEventListener("resize", size); };
  }, []);
  const go = (k: number) => {
    const el = root.current!, next = k < END ? CHAPTERS[k + 1].at : LAST, f = k === 0 ? 0 : k === END ? LAST : CHAPTERS[k].at + (next - CHAPTERS[k].at) * 0.45;
    scrollTo({ top: el.offsetTop + (el.offsetHeight - innerHeight) * (k === END ? 1 : progressAt(f)), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <section ref={root} className="film on-dark" id="transformation" aria-label="Du plan à la maison">
      <div className="film-stage">
        <picture><source media="(max-width: 899px)" srcSet={`/images/film-s/0000.webp?v=${film.v}`} /><img src={`/images/film/0000.webp?v=${film.v}`} alt="Plan de maison posé sur une table à dessin" fetchPriority="high" /></picture>
        <canvas ref={canvas} aria-hidden="true" />
        <ol className="film-text" ref={texts}>{CHAPTERS.map((c, k) => { const T = k ? "h2" : "h1"; return (
          <li key={c.label} inert={k !== step} style={{ visibility: k ? "hidden" : "visible" }}>
            <T className="line"><span>{c.a}</span> <em>{c.b}</em></T><p className="line"><span>{c.text}</span></p>
            {(k === 0 || k === END) && <div className="line go"><span>{k ? end : children}</span></div>}
          </li>); })}</ol>
        <nav ref={marks} className="film-time" aria-label="Chapitres du film">{CHAPTERS.map((c, k) => <button key={c.label} type="button" style={{ "--at": +back(c.at).toFixed(4) } as React.CSSProperties} aria-current={k === step ? "step" : undefined} onClick={() => go(k)}><span>{c.label}</span></button>)}</nav>
        <p className={step === 0 ? "film-hint on" : "film-hint"} aria-hidden="true">Défilez pour construire</p>
      </div>
    </section>
  );
}
