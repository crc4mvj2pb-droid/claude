/** Géométrie plane : unions, décalages, rectangles inscrits. */
import pc, { type MultiPolygon, type Polygon } from "polygon-clipping";
import type { Pt, Wall } from "./schema";

export type { MultiPolygon };
const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
export const roundPt = (p: Pt): Pt => [r4(p[0]), r4(p[1])];
const asPoly = (ring: Pt[]): Polygon => [ring.map(roundPt)];

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const wallLength = (w: Pick<Wall, "a" | "b">) => dist(w.a, w.b);

export function wallFrame(w: Pick<Wall, "a" | "b">) {
  const len = wallLength(w) || 1e-6;
  const u: Pt = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
  return { len, u, n: [-u[1], u[0]] as Pt };
}

export function safeUnion(polys: (Polygon | MultiPolygon)[]): MultiPolygon {
  if (!polys.length) return [];
  try {
    return pc.union(polys[0], ...polys.slice(1));
  } catch {
    // La bibliothèque échoue parfois sur des arêtes quasi confondues : union incrémentale tolérante.
    let acc: MultiPolygon = [];
    for (const p of polys) {
      try { acc = acc.length ? pc.union(acc, p) : pc.union(p); } catch { /* polygone dégénéré ignoré */ }
    }
    return acc;
  }
}
export function safeDiff(a: MultiPolygon, b: (Polygon | MultiPolygon)[]): MultiPolygon {
  if (!a.length || !b.length) return a;
  try { return pc.difference(a, ...b); } catch {
    let acc = a;
    for (const p of b) try { acc = pc.difference(acc, p); } catch { /* ignoré */ }
    return acc;
  }
}
export const unionRings = (rings: Pt[][]) => safeUnion(rings.map(asPoly));
export const ringPoly = asPoly;

/** Anneau sans point de fermeture ni points alignés. */
export function openRing(ring: readonly (readonly number[])[]): Pt[] {
  const pts = ring.map((p) => [p[0], p[1]] as Pt);
  if (pts.length > 1 && dist(pts[0], pts[pts.length - 1]) < 1e-6) pts.pop();
  return pts.filter((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-5;
  });
}

export function signedArea(ring: Pt[]) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % ring.length];
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
}
export const area = (ring: Pt[]) => Math.abs(signedArea(ring));

export function centroid(ring: Pt[]): Pt {
  const A = signedArea(ring);
  if (Math.abs(A) < 1e-9) return ring[0];
  let x = 0, y = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], c = p[0] * q[1] - q[0] * p[1];
    x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c;
  }
  return [x / (6 * A), y / (6 * A)];
}

export function inRing(p: Pt, ring: readonly (readonly number[])[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export const inMulti = (p: Pt, mp: MultiPolygon) => mp.some((poly) => inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h)));

export function bounds(pts: Iterable<Pt>) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x0 === Infinity) return { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 };
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

/** Décale un anneau (d > 0 : vers l'extérieur) par intersection des arêtes voisines. */
export function offsetRing(ringIn: Pt[], d: number): Pt[] {
  const ring = signedArea(ringIn) > 0 ? ringIn : [...ringIn].reverse();
  const n = ring.length;
  const edges = ring.map((p, i) => {
    const q = ring[(i + 1) % n], L = dist(p, q) || 1e-9;
    const nx = (q[1] - p[1]) / L, ny = -(q[0] - p[0]) / L;
    return { p: [p[0] + nx * d, p[1] + ny * d] as Pt, u: [(q[0] - p[0]) / L, (q[1] - p[1]) / L] as Pt };
  });
  return ring.map((_, i) => {
    const e = edges[(i + n - 1) % n], f = edges[i];
    const det = e.u[0] * f.u[1] - e.u[1] * f.u[0];
    if (Math.abs(det) < 1e-6) return f.p;
    const t = ((f.p[0] - e.p[0]) * f.u[1] - (f.p[1] - e.p[1]) * f.u[0]) / det;
    return [e.p[0] + e.u[0] * t, e.p[1] + e.u[1] * t] as Pt;
  });
}

const near = (p: Pt, w: Wall) => {
  const { len, u } = wallFrame(w);
  const t = Math.max(0, Math.min(len, (p[0] - w.a[0]) * u[0] + (p[1] - w.a[1]) * u[1]));
  return dist(p, [w.a[0] + u[0] * t, w.a[1] + u[1] * t]);
};
export const distToWall = near;

/** Emprise au sol d'un mur, prolongée aux jonctions pour fermer les angles. */
export function wallQuad(w: Wall, all: Wall[]): Pt[] {
  const { u, n } = wallFrame(w);
  const ext = (p: Pt) => {
    let e = 0;
    for (const o of all) if (o !== w) {
      const f = wallFrame(o);
      if (Math.abs(f.u[0] * u[0] + f.u[1] * u[1]) > 0.98) continue;
      if (near(p, o) < o.thickness / 2 + 0.02) e = Math.max(e, o.thickness / 2);
    }
    return e;
  };
  const ea = ext(w.a), eb = ext(w.b), h = w.thickness / 2;
  const a: Pt = [w.a[0] - u[0] * ea, w.a[1] - u[1] * ea], b: Pt = [w.b[0] + u[0] * eb, w.b[1] + u[1] * eb];
  return [
    [a[0] + n[0] * h, a[1] + n[1] * h], [b[0] + n[0] * h, b[1] + n[1] * h],
    [b[0] - n[0] * h, b[1] - n[1] * h], [a[0] - n[0] * h, a[1] - n[1] * h],
  ];
}

/** Contour plein du bâtiment à un niveau : union des murs, trous comblés. */
export function footprint(walls: Wall[]): MultiPolygon {
  const u = safeUnion(walls.map((w) => asPoly(wallQuad(w, walls))));
  // Un anneau isolé très petit (poteau, bruit) n'est pas un bâtiment.
  return safeUnion(u.map((p) => [p[0]] as Polygon)).filter((p) => area(openRing(p[0])) > 1);
}

export type Rect = { x: number; y: number; w: number; h: number };

/** Plus grand rectangle aligné aux axes inscrit dans un anneau (grille des coordonnées distinctes). */
export function largestRect(ring: Pt[], must?: (r: Rect) => boolean, step = 0): Rect | null {
  const uniq = (v: number[]) => [...new Set(v.map((n) => Math.round(n * 100) / 100))].sort((a, b) => a - b);
  let xs = uniq(ring.map((p) => p[0])), ys = uniq(ring.map((p) => p[1]));
  if (step) {
    const b = bounds(ring);
    for (let x = b.x0; x < b.x1; x += step) xs.push(x);
    for (let y = b.y0; y < b.y1; y += step) ys.push(y);
    xs = uniq(xs); ys = uniq(ys);
  }
  const nx = xs.length - 1, ny = ys.length - 1;
  if (nx < 1 || ny < 1) return null;
  const inside = Array.from({ length: ny }, (_, j) => Array.from({ length: nx }, (_, i) => inRing([(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2], ring)));
  let best: Rect | null = null, bestA = 0;
  for (let j0 = 0; j0 < ny; j0++) {
    const ok = new Array(nx).fill(true);
    for (let j1 = j0; j1 < ny; j1++) {
      for (let i = 0; i < nx; i++) ok[i] = ok[i] && inside[j1][i];
      for (let i = 0; i < nx; i++) {
        if (!ok[i]) continue;
        let k = i;
        while (k + 1 < nx && ok[k + 1]) k++;
        const r = { x: xs[i], y: ys[j0], w: xs[k + 1] - xs[i], h: ys[j1 + 1] - ys[j0] };
        if (r.w * r.h > bestA && (!must || must(r))) { best = r; bestA = r.w * r.h; }
        i = k;
      }
    }
  }
  return best;
}

/** Recouvre un contour par ses rectangles maximaux : une toiture par corps de bâtiment. */
export function coverRects(ring: Pt[], max = 5): Rect[] {
  const out: Rect[] = [];
  const total = area(ring);
  for (let k = 0; k < max; k++) {
    const covered = out.map((r) => asPoly([[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]));
    const rest = safeDiff([asPoly(ring)], covered).map((p) => openRing(p[0])).filter((p) => area(p) > Math.max(1, total * 0.02));
    if (!rest.length) break;
    const big = rest.sort((a, b) => area(b) - area(a))[0];
    const seed = largestRect(big);
    if (!seed) break;
    const c: Pt = [seed.x + seed.w / 2, seed.y + seed.h / 2];
    const r = largestRect(ring, (q) => c[0] > q.x && c[0] < q.x + q.w && c[1] > q.y && c[1] < q.y + q.h);
    if (!r) break;
    out.push(r);
  }
  return out;
}
