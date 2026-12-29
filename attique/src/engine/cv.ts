/**
 * Lecture géométrique d'un plan, sans IA : murs pleins, creux ou hachurés, ouvertures et pièces.
 * Entrée : niveaux de gris. Fonctionne sur les plans propres aux murs orthogonaux.
 * Les plans obliques, croquis et façades relèvent du moteur de vision (server/analysis/vision.ts).
 */
import { area, bounds, footprint, openRing } from "./geom2d";
import type { Level, Opening, Pt, Room, RoomType, Wall } from "./schema";

export type Gray = { data: Uint8Array | Uint8ClampedArray; width: number; height: number };
export type CvResult = { level: Level; scale: number; origin: Pt; confidence: number; notes: string[] };
export class PlanReadError extends Error {}

type Seg = { h: boolean; c: number; t: number; a: number; b: number };

function otsu(g: Gray) {
  const hist = new Array(256).fill(0);
  for (const v of g.data) hist[v]++;
  const total = g.data.length;
  let sum = 0; hist.forEach((n, i) => (sum += i * n));
  let sb = 0, wb = 0, best = 0, th = 128;
  for (let i = 0; i < 256; i++) {
    wb += hist[i]; if (!wb || wb === total) continue;
    sb += i * hist[i];
    const d = sb / wb - (sum - sb) / (total - wb), v = wb * (total - wb) * d * d;
    if (v > best) { best = v; th = i; }
  }
  return th;
}

/** Longueur du segment plein horizontal (ou vertical) passant par chaque pixel. */
function runs(m: Uint8Array, w: number, h: number, horizontal: boolean) {
  const out = new Int32Array(m.length);
  const [N, M] = horizontal ? [h, w] : [w, h];
  const at = horizontal ? (i: number, j: number) => i * w + j : (i: number, j: number) => j * w + i;
  for (let i = 0; i < N; i++) for (let j = 0; j < M;) {
    if (!m[at(i, j)]) { j++; continue; }
    let k = j; while (k < M && m[at(i, k)]) k++;
    for (let q = j; q < k; q++) out[at(i, q)] = k - j;
    j = k;
  }
  return out;
}

function components(m: Uint8Array, w: number, h: number) {
  const label = new Int32Array(m.length).fill(-1), list: { x0: number; y0: number; x1: number; y1: number; n: number }[] = [];
  const stack: number[] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || label[s] >= 0) continue;
    const id = list.length, c = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
    list.push(c); label[s] = id; stack.push(s);
    while (stack.length) {
      const p = stack.pop()!, x = p % w, y = (p / w) | 0;
      c.n++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      if (x > 0 && m[p - 1] && label[p - 1] < 0) { label[p - 1] = id; stack.push(p - 1); }
      if (x < w - 1 && m[p + 1] && label[p + 1] < 0) { label[p + 1] = id; stack.push(p + 1); }
      if (y > 0 && m[p - w] && label[p - w] < 0) { label[p - w] = id; stack.push(p - w); }
      if (y < h - 1 && m[p + w] && label[p + w] < 0) { label[p + w] = id; stack.push(p + w); }
    }
  }
  return { label, list };
}

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };

/** Comble les murs dessinés en double trait : régions blanches fines et allongées, enfermées entre deux traits. */
function fillHollow(ink: Uint8Array, w: number, h: number, maxT: number) {
  const white = ink.map((v) => (v ? 0 : 1)) as Uint8Array;
  const { label, list } = components(white, w, h);
  const rh = runs(white, w, h, true), rv = runs(white, w, h, false);
  const thin = list.map((c) => c.n > maxT * 3 && Math.max(c.x1 - c.x0, c.y1 - c.y0) > maxT * 1.1);
  // Deux bandes jumelles séparées par un trait : les vantaux d'une fenêtre, pas un mur.
  const cand = list.map((_, i) => i).filter((i) => thin[i]);
  const pane = new Set<number>();
  for (const i of cand) for (const j of cand) if (i < j) {
    const p = list[i], q = list[j], near = (a: number, b: number) => Math.abs(a - b) <= 3;
    if (near(p.x0, q.x0) && near(p.x1, q.x1) && (near(p.y1 + 2, q.y0) || near(q.y1 + 2, p.y0))) { pane.add(i); pane.add(j); }
    if (near(p.y0, q.y0) && near(p.y1, q.y1) && (near(p.x1 + 2, q.x0) || near(q.x1 + 2, p.x0))) { pane.add(i); pane.add(j); }
  }
  pane.forEach((i) => (thin[i] = false));
  const over = new Int32Array(list.length);
  for (let i = 0; i < label.length; i++) if (label[i] >= 0 && Math.min(rh[i], rv[i]) > maxT) over[label[i]]++;
  const out = ink.slice();
  let filled = 0;
  for (let i = 0; i < label.length; i++) { const l = label[i]; if (l >= 0 && thin[l] && over[l] < list[l].n * 0.3) { out[i] = 1; filled++; } }
  return { mask: out, filled };
}

function segments(ink: Uint8Array, w: number, h: number, minT: number, maxT: number, minL: number): Seg[] {
  const rh = runs(ink, w, h, true), rv = runs(ink, w, h, false), out: Seg[] = [];
  for (const horizontal of [true, false]) {
    const along = horizontal ? rh : rv, across = horizontal ? rv : rh, m = new Uint8Array(ink.length);
    for (let i = 0; i < m.length; i++) m[i] = along[i] >= minL && across[i] >= minT ? 1 : 0;
    const { list } = components(m, w, h);
    for (const c of list) {
      const L = horizontal ? c.x1 - c.x0 + 1 : c.y1 - c.y0 + 1, T = horizontal ? c.y1 - c.y0 + 1 : c.x1 - c.x0 + 1;
      if (L < minL) continue;
      // Profil d'épaisseur : isole la bande principale si la composante a des excroissances.
      const prof: number[] = new Array(T).fill(0);
      for (let i = 0; i < T; i++) for (let j = 0; j < L; j++) prof[i] += m[horizontal ? (c.y0 + i) * w + c.x0 + j : (c.y0 + j) * w + c.x0 + i];
      for (let i = 0; i < T;) {
        if (prof[i] < minL) { i++; continue; }
        let k = i; while (k < T && prof[k] >= minL && prof[k] > prof[i] * 0.5 && prof[k] < prof[i] * 2) k++;
        const t = k - i;
        if (t >= minT && t <= maxT * 1.4) {
          const mid = i + (t >> 1);
          let a = -1;
          for (let j = 0; j <= L; j++) {
            const on = j < L && m[horizontal ? (c.y0 + mid) * w + c.x0 + j : (c.y0 + j) * w + c.x0 + mid];
            if (on && a < 0) a = j;
            if (!on && a >= 0) {
              if (j - a >= minL) { const o = horizontal ? c.x0 : c.y0; out.push({ h: horizontal, c: (horizontal ? c.y0 : c.x0) + i + t / 2, t, a: o + a, b: o + j }); }
              a = -1;
            }
          }
        }
        i = Math.max(k, i + 1);
      }
    }
  }
  return out;
}

/** Hypothèse d'échelle quand l'utilisateur n'a donné aucune cote : porte ≈ 0,85 m, sinon mur extérieur ≈ 0,30 m. */
export function readPlan(gray: Gray, opt: { widthMeters?: number; levelId?: string; name?: string } = {}): CvResult {
  const { width: W, height: Hh } = gray, th = otsu(gray), notes: string[] = [];
  let ink = new Uint8Array(W * Hh);
  let dark = 0;
  for (let i = 0; i < ink.length; i++) if (gray.data[i] <= th) { ink[i] = 1; dark++; }
  if (dark > ink.length / 2) for (let i = 0; i < ink.length; i++) ink[i] ^= 1; // plan en négatif (cyanotype)
  // Traits fins (menuiseries) : seuil plus sensible, car l'anticrénelage les éclaircit.
  let bg = 0, fg = 0, nb = 0;
  for (let i = 0; i < ink.length; i++) if (ink[i]) fg += gray.data[i]; else { bg += gray.data[i]; nb++; }
  bg /= nb || 1; fg /= ink.length - nb || 1;
  const drawn = new Uint8Array(ink.length);
  for (let i = 0; i < ink.length; i++) drawn[i] = Math.abs(gray.data[i] - bg) > Math.abs(fg - bg) * 0.28 ? 1 : 0;
  const size = Math.max(W, Hh);

  // Épaisseur de mur : pic de l'histogramme des traits épais et longs.
  const estimate = (m: Uint8Array) => {
    const rh = runs(m, W, Hh, true), rv = runs(m, W, Hh, false), hist = new Array(120).fill(0);
    for (let i = 0; i < m.length; i++) if (m[i]) { const t = Math.min(rh[i], rv[i]), l = Math.max(rh[i], rv[i]); if (l > size * 0.025 && l > t * 2.2 && t < 120) hist[t]++; }
    const floor = Math.max(4, Math.round(size * 0.0035));
    let mass = 0, top = 0;
    for (let t = floor; t < 120; t++) { mass += hist[t]; if (hist[t] > hist[top] * 1 || top < floor) top = t; }
    let max = top; for (let t = floor; t < 120; t++) if (hist[t] > mass * 0.04) max = Math.max(max, t);
    let min = top; for (let t = 119; t >= floor; t--) if (hist[t] > mass * 0.025) min = Math.min(min, t);
    return { mass, min, max };
  };
  let est = estimate(ink);
  const filled = fillHollow(ink, W, Hh, Math.round(size * 0.022));
  const est2 = estimate(filled.mask);
  if (est.mass < size * 6 || est2.mass > est.mass * 2.2) {
    if (est2.mass > size * 4) { ink = filled.mask as typeof ink; est = est2; notes.push("Murs dessinés en double trait : l'intérieur a été reconstitué."); }
  }
  if (est.mass < size * 4) throw new PlanReadError("Aucun mur net n'a été repéré. La lecture géométrique attend un plan aux murs pleins ou en double trait, vus de dessus.");
  const minT = Math.max(3, Math.round(Math.min(est.min * 0.7, est.max * 0.28))), maxT = Math.round(est.max * 1.35);
  let segs = segments(ink, W, Hh, minT, maxT, Math.max(maxT * 1.15, size * 0.012));

  // Écarte ce qui est loin du bâtiment (cartouche, légende) : on garde le plus grand amas connexe.
  const reach = size * 0.34;
  const group = segs.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
  const box = (s: Seg) => s.h ? [s.a, s.c - s.t / 2, s.b, s.c + s.t / 2] : [s.c - s.t / 2, s.a, s.c + s.t / 2, s.b];
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const p = box(segs[i]), q = box(segs[j]);
    const gx = Math.max(p[0] - q[2], q[0] - p[2], 0), gy = Math.max(p[1] - q[3], q[1] - p[3], 0);
    const collinear = segs[i].h === segs[j].h && Math.abs(segs[i].c - segs[j].c) < maxT;
    if ((collinear && gx + gy < reach) || gx + gy < maxT * 0.8) group[find(i)] = find(j);
  }
  const weight = new Map<number, number>();
  segs.forEach((s, i) => weight.set(find(i), (weight.get(find(i)) ?? 0) + s.b - s.a));
  const main = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0];
  segs = segs.filter((_, i) => find(i) === main);
  if (segs.length < 4) throw new PlanReadError("Trop peu de murs lisibles pour reconstruire un bâtiment. Essayez une image plus nette ou recadrée sur le plan.");

  // Alignement : murs voisins de même direction ramenés sur un axe commun.
  for (const horizontal of [true, false]) {
    const list = segs.filter((s) => s.h === horizontal).sort((a, b) => a.c - b.c);
    for (let i = 0; i < list.length;) {
      let k = i + 1; while (k < list.length && list[k].c - list[k - 1].c < est.min * 0.6) k++;
      const g = list.slice(i, k), L = g.reduce((s, q) => s + q.b - q.a, 0), c = g.reduce((s, q) => s + q.c * (q.b - q.a), 0) / L;
      g.forEach((q) => (q.c = c));
      i = k;
    }
  }

  // Extrémités ramenées sur l'axe du mur perpendiculaire touché.
  const snap = (s: Seg, e: "a" | "b") => {
    let best = Infinity, v = s[e];
    for (const o of segs) if (o.h !== s.h && s.c > o.a - o.t * 1.2 && s.c < o.b + o.t * 1.2) { const d = Math.abs(o.c - s[e]); if (d < o.t * 0.5 + 3 + s.t * 0.5 && d < best) { best = d; v = o.c; } }
    return { v, hit: best < Infinity };
  };
  const ends = segs.map((s) => ({ a: snap(s, "a"), b: snap(s, "b") }));
  segs.forEach((s, i) => { s.a = ends[i].a.v; s.b = ends[i].b.v; });

  // Fusion des segments alignés : l'interruption devient une ouverture.
  type Gap = { a: number; b: number };
  type Raw = Seg & { gaps: Gap[] };
  const raws: Raw[] = [];
  const maxGap = reach;
  for (const horizontal of [true, false]) {
    const byAxis = new Map<number, Seg[]>();
    for (const s of segs.filter((q) => q.h === horizontal)) byAxis.set(s.c, [...(byAxis.get(s.c) ?? []), s]);
    for (const list of byAxis.values()) {
      list.sort((p, q) => p.a - q.a);
      let cur: Raw | null = null;
      for (const s of list) {
        const alike = cur && Math.abs(s.t - cur.t) < Math.max(3, 0.28 * Math.max(s.t, cur.t));
        if (cur && alike && s.a <= cur.b + 2) { cur.b = Math.max(cur.b, s.b); cur.t = Math.max(cur.t, s.t); continue; }
        // Une interruption n'est une ouverture que si rien ne la traverse et si un trait ou une cloison la justifie.
        const crossed = cur && segs.some((o) => o.h !== horizontal && o.c > cur!.b + maxT && o.c < s.a - maxT && o.a < s.c - o.t && o.b > s.c + o.t);
        if (cur && s.a - cur.b < maxGap && s.a > cur.b + 2 && !crossed) {
          cur.gaps.push({ a: cur.b, b: s.a });
          if (alike) { cur.b = s.b; cur.t = Math.max(cur.t, s.t); continue; }
          cur.b = s.a; // l'épaisseur change après l'ouverture : nouveau mur
        }
        cur = { ...s, gaps: [] }; raws.push(cur);
      }
    }
  }
  // Porte collée à un mur perpendiculaire : l'extrémité libre est prolongée jusqu'à lui.
  const doorMax = Math.max(size * 0.09, maxT * 5);
  for (const r of raws) for (const e of ["a", "b"] as const) {
    const dir = e === "a" ? -1 : 1;
    const cross = raws.filter((o) => o !== r && o.h !== r.h && r.c > o.a - o.t && r.c < o.b + o.t);
    if (cross.some((o) => Math.abs(o.c - r[e]) < o.t * 0.5 + 3)) continue;
    const next = cross.filter((o) => (o.c - r[e]) * dir > 0).sort((p, q) => Math.abs(p.c - r[e]) - Math.abs(q.c - r[e]))[0];
    if (!next || Math.abs(next.c - r[e]) > doorMax) continue;
    // Le petit jambage éventuel, trop court pour être un mur, borne l'ouverture.
    let stop = Math.round(r[e]) + dir * 3;
    const full = (q: number) => { let n = 0; for (let d = -Math.floor(r.t / 2) + 1; d < r.t / 2; d++) { const x = r.h ? q : Math.round(r.c + d), y = r.h ? Math.round(r.c + d) : q; n += ink[y * W + x] ?? 0; } return n > r.t * 0.7; };
    while ((next.c - next.t / 2 - stop * 1) * dir > 0 && !full(stop)) stop += dir;
    r.gaps.push(dir < 0 ? { a: stop, b: r.a } : { a: r.b, b: stop });
    r[e] = next.c;
  }

  // Traits fins parallèles dans l'interruption : signature d'une fenêtre.
  const lines = (r: Raw, g: Gap) => {
    const m = Math.round((g.b - g.a) * 0.15), a = Math.round(g.a + m), b = Math.round(g.b - m), half = Math.ceil(r.t / 2 + 3), n = Math.max(1, b - a);
    let count = 0, on = false;
    for (let d = -half; d <= half; d++) {
      let s = 0;
      for (let q = a; q < b; q++) {
        const v = (k: number) => { const x = r.h ? q : Math.round(r.c + d + k), y = r.h ? Math.round(r.c + d + k) : q; return x >= 0 && y >= 0 && x < W && y < Hh && drawn[y * W + x]; };
        if (v(0)) s++;
      }
      const l = s / n > 0.75;
      if (l && !on) count++;
      on = l;
    }
    return count;
  };

  // Emprise provisoire pour distinguer façade et cloison.
  const px = raws.map((r, i): Wall => ({ id: `${i}`, a: r.h ? [r.a, r.c] : [r.c, r.a], b: r.h ? [r.b, r.c] : [r.c, r.b], thickness: r.t, openings: [] }));
  const print = footprint(px);
  const box0 = bounds(print.flatMap((p) => openRing(p[0])));
  if (!print.length) throw new PlanReadError("Le contour du bâtiment n'est pas fermé : vérifiez que le plan est entier et non rogné.");
  const isOut = (r: Raw, mid = (r.a + r.b) / 2) => {
    const d = r.t / 2 + maxT * 0.6;
    const sides = [-d, d].map((e) => (r.h ? ([mid, r.c + e] as Pt) : ([r.c + e, mid] as Pt)));
    return sides.filter((p) => print.some((g) => inside(p, g[0]))).length === 1;
  };

  // Échelle.
  const doors: number[] = [];
  for (const r of raws) for (const g of r.gaps) if (lines(r, g) < 1 && g.b - g.a > maxT * 0.8) doors.push(g.b - g.a);
  let scale: number;
  if (opt.widthMeters) scale = opt.widthMeters / box0.w;
  else {
    const outer = median(raws.filter((r) => isOut(r)).map((r) => r.t)) || est.max;
    const byWall = 0.3 / outer, small = doors.filter((d) => d * byWall > 0.55 && d * byWall < 1.4);
    scale = small.length >= 2 ? 0.86 / median(small) : byWall;
    if (box0.w * scale < 4 || box0.w * scale > 80) scale = 12 / box0.w;
    notes.push(`Échelle estimée d'après ${small.length >= 2 ? "la largeur des portes" : "l'épaisseur des murs"} : façade de ${(box0.w * scale).toFixed(1).replace(".", ",")} m. Corrigez-la si vous connaissez une cote.`);
  }
  const origin: Pt = [-box0.x0 * scale, -box0.y0 * scale];
  const M = (x: number, y: number): Pt => [+(x * scale + origin[0]).toFixed(3), +(y * scale + origin[1]).toFixed(3)];
  const id = opt.levelId ?? "n0";

  let entrance = false;
  const walls: Wall[] = raws.map((r, i) => {
    const openings: Opening[] = [];
    for (const g of r.gaps) {
      const out = isOut(r, (g.a + g.b) / 2);
      const width = (g.b - g.a) * scale, offset = ((g.a + g.b) / 2 - r.a) * scale, n = lines(r, g);
          if (width < 0.35) continue;
      let kind: Opening["kind"], sill = 0, height = 2.1;
      if (out && n >= 1 && !(n === 1 && width < 1.1 && width > 0.75)) { kind = width >= 2.05 ? "bay" : "window"; if (kind === "window") { sill = 0.95; height = 1.2; } else height = 2.25; }
      else if (out && width > 2 && width < 6) { kind = "garage"; height = 2.2; }
      else if (out) { kind = "entrance"; height = 2.2; entrance = true; }
      else kind = width > 1.15 ? "passage" : "door";
      openings.push({ id: `${id}w${i}o${openings.length}`, kind, offset: +offset.toFixed(3), width: +Math.min(width, 14).toFixed(3), sill, height });
    }
    return { id: `${id}w${i}`, a: r.h ? M(r.a, r.c) : M(r.c, r.a), b: r.h ? M(r.b, r.c) : M(r.c, r.b), thickness: +Math.min(1.2, Math.max(0.06, r.t * scale)).toFixed(3), openings };
  });
  if (!entrance) notes.push("Aucune porte d'entrée identifiée avec certitude : ajoutez-la dans l'éditeur si besoin.");

  const rooms = findRooms(raws, box0, W, Hh, scale, M, id);
  if (!rooms.length) notes.push("Aucune pièce fermée détectée.");
  else notes.push("La lecture géométrique ne lit pas les textes : le nom des pièces est déduit de leur surface.");
  const perimeter = raws.filter((r) => isOut(r)).reduce((s, r) => s + r.b - r.a, 0);
  const closed = Math.min(1, perimeter / (2 * (box0.w + box0.h)));
  const confidence = Math.max(0.1, Math.min(0.95, 0.35 + 0.35 * closed + 0.05 * Math.min(5, rooms.length)));
  return { level: { id, name: opt.name ?? "Rez-de-chaussée", height: 2.7, walls, rooms }, scale, origin, confidence, notes };
}

function inside(p: Pt, ring: readonly (readonly number[])[]) {
  let r = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) r = !r;
  }
  return r;
}

/** Pièces : espaces libres une fois les ouvertures refermées, contours suivis sur la grille des axes de murs. */
function findRooms(raws: { h: boolean; c: number; t: number; a: number; b: number }[], box: ReturnType<typeof bounds>, W: number, H: number, scale: number, M: (x: number, y: number) => Pt, id: string): Room[] {
  const free = new Uint8Array(W * H);
  for (let y = Math.max(0, Math.floor(box.y0)); y < Math.min(H, box.y1); y++) for (let x = Math.max(0, Math.floor(box.x0)); x < Math.min(W, box.x1); x++) free[y * W + x] = 1;
  for (const r of raws) {
    const e = r.t / 2, [x0, x1, y0, y1] = r.h ? [r.a, r.b, r.c - e, r.c + e] : [r.c - e, r.c + e, r.a, r.b];
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(H, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, Math.round(x1)); x++) free[y * W + x] = 0;
  }
  const { label, list } = components(free, W, H);
  const rooms: { polygon: Pt[]; a: number }[] = [];
  list.forEach((c, i) => {
    const a = c.n * scale * scale;
    if (a < 0.9) return;
    // Région extérieure d'un plan en L : elle touche le bord de la boîte englobante.
    if (c.x0 <= box.x0 + 2 || c.y0 <= box.y0 + 2 || c.x1 >= box.x1 - 3 || c.y1 >= box.y1 - 3) return;
    const ring = trace(label, i, c, W);
    if (ring.length >= 4) rooms.push({ polygon: ring.map(([x, y]) => M(x, y)), a });
  });
  rooms.sort((p, q) => q.a - p.a);
  const names: Record<string, number> = {};
  return rooms.map((r, i) => {
    let type: RoomType = "other", name = "Pièce";
    if (i === 0) [type, name] = ["living", "Séjour"];
    else if (r.a < 2.4) [type, name] = ["wc", "WC"];
    else if (r.a < 7) [type, name] = ["bathroom", "Salle d'eau"];
    else if (i === 1 && rooms.length > 3) [type, name] = ["kitchen", "Cuisine"];
    else if (r.a >= 8) [type, name] = ["bedroom", "Chambre"];
    names[name] = (names[name] ?? 0) + 1;
    return { id: `${id}r${i}`, name: names[name] > 1 ? `${name} ${names[name]}` : name, type, polygon: r.polygon };
  }).filter((r) => area(r.polygon) > 0.5);
}

/** Contour rectilinéaire d'une composante, débarrassé des marches de quelques pixels. */
function trace(label: Int32Array, id: number, c: { x0: number; y0: number; x1: number; y1: number }, W: number): Pt[] {
  const on = (x: number, y: number) => x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1 && label[y * W + x] === id;
  let x = c.x0, y = c.y0;
  while (!on(x, y)) x++;
  const sx = x, sy = y, pts: Pt[] = [[x, y]];
  let d = 0; // 0 droite, 1 bas, 2 gauche, 3 haut ; la région reste à droite du parcours
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const cell = (dd: number, right: boolean): boolean => {
    const k = right ? 0 : 1;
    if (dd === 0) return on(x, y - k); if (dd === 1) return on(x - 1 + k, y); if (dd === 2) return on(x - 1, y - 1 + k); return on(x - k, y - 1);
  };
  for (let guard = 0; guard < 4e5; guard++) {
    const left = cell(d, false), right = cell(d, true);
    if (left && right) { pts.push([x, y]); d = (d + 3) % 4; }
    else if (!right) { pts.push([x, y]); d = (d + 1) % 4; if (guard && x === sx && y === sy && d === 0) break; continue; }
    x += D[d][0]; y += D[d][1];
    if (x === sx && y === sy) break;
  }
  // Suppression des décrochements inférieurs à 4 px.
  let r = openRing(pts);
  for (let pass = 0; pass < 6; pass++) {
    const i = r.findIndex((p, k) => { const q = r[(k + 1) % r.length]; return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 4; });
    if (i < 0 || r.length <= 4) break;
    // Arête courte p-q : on la supprime et on aligne le sommet suivant sur la précédente.
    const n = r.length, p = r[i], q = r[(i + 1) % n], vertical = Math.abs(p[0] - q[0]) < Math.abs(p[1] - q[1]), nx = (i + 2) % n;
    r = openRing(r.map((v, k): Pt => (k === nx ? (vertical ? [v[0], p[1]] : [p[0], v[1]]) : v)).filter((_, k) => k !== i && k !== (i + 1) % n));
  }
  return r;
}
