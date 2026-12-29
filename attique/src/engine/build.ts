/** BuildingModel -> maillages. Fonction pure, identique dans le navigateur et sur le serveur. */
import {
  bounds, coverRects, distToWall, footprint, inMulti, inRing, largestRect, offsetRing, openRing, ringPoly, safeDiff, safeUnion,
  wallFrame, wallQuad, type MultiPolygon, type Rect,
} from "./geom2d";
import { furnish } from "./furniture";
import { Mesher, type Frame, type Part, type V3 } from "./mesh";
import { levelElevation, SLAB, type BuildingModel, type Level, type Opening, type Pt, type Wall } from "./schema";
import { growTree } from "./trees";

export type BuildOptions = { furniture?: boolean; trees?: boolean; ground?: boolean; leaves?: number; groundSize?: number };

export function buildMeshes(model: BuildingModel, opt: BuildOptions = {}): Part[] {
  const { furniture = true, trees = true, ground = true, leaves = 1, groundSize } = opt;
  const m = new Mesher();
  const prints = model.levels.map((l) => footprint(l.walls));
  model.levels.forEach((level, i) => {
    const z = levelElevation(model, i);
    buildWalls(m, model, level, i, z, prints[i]);
    buildFloor(m, model, level, i, z, prints[i]);
    if (furniture) for (const room of level.rooms) furnish(m, room, level, i, z);
    if (i < model.levels.length - 1) buildIntermediateSlab(m, model, i, z + level.height, prints[i], prints[i + 1]);
  });
  buildRoof(m, model, prints);
  for (const v of model.volumes) {
    const p = m.part(v.layer === "roof" ? "roof" : "site", v.layer === "roof" ? model.levels.length : 0, v.material);
    m.prism(safeUnion([ringPoly(v.polygon)]), v.z, v.z + v.height, p);
  }
  buildSite(m, model, prints, ground, trees, leaves, groundSize);
  return m.list();
}

const cutQuad = (w: Wall, o: Opening): Pt[] => {
  const { u, n } = wallFrame(w), h = w.thickness / 2 + 0.03, a = o.offset - o.width / 2, b = o.offset + o.width / 2;
  const q = (t: number, s: number): Pt => [w.a[0] + u[0] * t + n[0] * s, w.a[1] + u[1] * t + n[1] * s];
  return [q(a, h), q(b, h), q(b, -h), q(a, -h)];
};

function buildWalls(m: Mesher, model: BuildingModel, level: Level, li: number, z: number, print: MultiPolygon) {
  const H = level.height;
  if (!level.walls.length) return;
  const all = safeUnion(level.walls.map((w) => ringPoly(wallQuad(w, level.walls))));
  const stops = new Set([0, H]);
  for (const w of level.walls) for (const o of w.openings) {
    stops.add(Math.min(H, Math.max(0, o.sill)));
    stops.add(Math.min(H, o.sill + o.height));
  }
  const zs = [...stops].sort((a, b) => a - b).filter((v, i, t) => !i || v - t[i - 1] > 0.004);
  const bands = zs.slice(1).map((z1, k) => {
    const mid = (zs[k] + z1) / 2;
    const cuts = level.walls.flatMap((w) => w.openings.filter((o) => mid > o.sill && mid < o.sill + o.height).map((o) => ringPoly(cutQuad(w, o))));
    return { z0: zs[k], z1, mp: safeDiff(all, cuts) };
  });
  const interior = m.part("walls", li, model.finishes.interior, "in");
  const facadeOf = (p: Pt) => {
    let best: Wall | null = null, bd = 0.6;
    for (const w of level.walls) { const d = distToWall(p, w); if (d < bd) { bd = d; best = w; } }
    return m.part("walls", li, best?.facade ?? model.finishes.facade);
  };
  bands.forEach((b, k) => {
    m.sides(b.mp, z + b.z0, z + b.z1, (mid, n) => {
      const p: Pt = [mid[0] + n[0] * 0.03, mid[1] + n[1] * 0.03];
      return inMulti(p, print) ? interior : facadeOf(mid);
    });
    const above = bands[k + 1]?.mp, below = bands[k - 1]?.mp;
    const top = above ? safeDiff(b.mp, [above]) : b.mp;
    m.cap(above ? interior : m.part("walls", li, "cut"), top, z + b.z1, true);
    if (below) m.cap(interior, safeDiff(b.mp, [below]), z + b.z0, false);
  });
  for (const w of level.walls) for (const o of w.openings) buildOpening(m, model, w, o, li, z, print);
}

/** +1 si le côté n du mur donne dehors, -1 si c'est l'autre, 0 pour une cloison. */
export function outwardSide(w: Wall, t: number, print: MultiPolygon) {
  const { u, n } = wallFrame(w), d = w.thickness / 2 + 0.12;
  const q = (s: number): Pt => [w.a[0] + u[0] * t + n[0] * s, w.a[1] + u[1] * t + n[1] * s];
  const plus = inMulti(q(d), print), minus = inMulti(q(-d), print);
  return plus === minus ? 0 : plus ? -1 : 1;
}

function buildOpening(m: Mesher, model: BuildingModel, w: Wall, o: Opening, li: number, z: number, print: MultiPolygon) {
  if (o.kind === "passage") return;
  const { u, n } = wallFrame(w);
  const side = outwardSide(w, o.offset, print) || 1;
  // Repère : y > 0 vers l'extérieur.
  const f: Frame = { o: [w.a[0] + u[0] * (o.offset - o.width / 2), w.a[1] + u[1] * (o.offset - o.width / 2)], u, n: [n[0] * side, n[1] * side], z: z + o.sill };
  const W = o.width, H = Math.min(o.height, 20), t = w.thickness / 2;
  const J = m.part("openings", li, model.finishes.joinery);
  const frame = (k: number, y0: number, y1: number) => {
    m.box(J, f, 0, k, 0, H, y0, y1); m.box(J, f, W - k, W, 0, H, y0, y1);
    m.box(J, f, k, W - k, H - k, H, y0, y1); if (o.kind !== "door") m.box(J, f, k, W - k, 0, k * 0.7, y0, y1);
  };
  if (o.kind === "window" || o.kind === "bay") {
    const k = o.kind === "bay" ? 0.05 : 0.055, y = -t * 0.15;
    frame(k, y - 0.035, y + 0.035);
    const n0 = Math.max(1, Math.round(W / (o.kind === "bay" ? 1.7 : 0.95)));
    for (let i = 1; i < n0; i++) m.box(J, f, (W * i) / n0 - k * 0.55, (W * i) / n0 + k * 0.55, k * 0.7, H - k, y - 0.03, y + 0.03);
    m.box(m.part("openings", li, "glass"), f, k, W - k, k * 0.7, H - k, y - 0.008, y + 0.008);
    if (o.kind === "window") {
      m.box(m.part("openings", li, model.finishes.joinery), f, -0.03, W + 0.03, -0.035, 0, t - 0.1, t + 0.045);
      const sh = model.finishes.shutters;
      if (sh && outwardSide(w, o.offset, print)) {
        const S = m.part("openings", li, sh), sw = W / 2;
        for (const x of [-sw - 0.02, W + 0.02]) {
          m.box(S, f, x, x + sw, 0, H, t + 0.015, t + 0.05);
          for (const h of [0.14, 0.8]) m.box(S, f, x + 0.04, x + sw - 0.04, H * h, H * h + 0.09, t + 0.05, t + 0.07);
        }
      }
    }
  } else if (o.kind === "door") {
    // Porte intérieure ouverte à 80° : la visite reste fluide et le débattement lisible.
    frame(0.045, -t - 0.012, t + 0.012);
    const a = (80 * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const hinge: Pt = [f.o[0] + u[0] * 0.05 - f.n[0] * t, f.o[1] + u[1] * 0.05 - f.n[1] * t];
    const du: Pt = [u[0] * c - f.n[0] * s, u[1] * c - f.n[1] * s], dn: Pt = [-u[0] * s - f.n[0] * c, -u[1] * s - f.n[1] * c];
    const leaf: Frame = { o: hinge, u: du, n: dn, z: f.z };
    m.box(m.part("openings", li, "joinery-white"), leaf, 0, W - 0.1, 0.008, H - 0.05, -0.02, 0.02);
    m.box(m.part("openings", li, "steel"), leaf, W - 0.26, W - 0.14, 1.02, 1.04, -0.06, 0.06);
  } else if (o.kind === "entrance") {
    frame(0.07, -0.05, 0.05);
    const glass = W > 1.25 ? 0.32 : 0;
    m.box(J, f, 0.07, W - 0.07 - glass, 0.02, H - 0.07, -0.03, 0.03);
    if (glass) m.box(m.part("openings", li, "glass"), f, W - 0.07 - glass, W - 0.07, 0.05, H - 0.07, -0.01, 0.01);
    m.box(m.part("openings", li, "steel"), f, W - 0.24 - glass, W - 0.2 - glass, H * 0.25, H * 0.78, 0.06, 0.09);
  } else {
    frame(0.05, -0.04, 0.04);
    const rows = Math.max(3, Math.round(H / 0.5));
    for (let i = 0; i < rows; i++) m.box(J, f, 0.05, W - 0.05, (H * i) / rows + 0.006, (H * (i + 1)) / rows - 0.006, -0.03, 0.025);
  }
}

function buildFloor(m: Mesher, model: BuildingModel, level: Level, li: number, z: number, print: MultiPolygon) {
  if (li === 0) {
    const base = m.part("floor", li, "concrete");
    m.sides(print, -0.35, z, () => base);
  }
  m.cap(m.part("floor", li, model.finishes.floor), print, z, true);
  for (const r of level.rooms) {
    const wet = ["bathroom", "wc", "laundry", "kitchen"].includes(r.type);
    const mat = r.floor ?? (wet ? "floor-tile" : r.type === "garage" || r.type === "storage" ? "concrete" : null);
    if (mat && mat !== model.finishes.floor) m.cap(m.part("floor", li, mat), safeUnion([ringPoly(r.polygon)]), z + 0.006, true);
  }
}

function buildIntermediateSlab(m: Mesher, model: BuildingModel, li: number, z: number, below: MultiPolygon, above: MultiPolygon) {
  const mp = safeUnion([below, above]);
  if (!mp.length) return;
  const facade = m.part("slab", li + 1, model.finishes.facade);
  m.sides(mp, z, z + SLAB, () => facade);
  m.cap(m.part("slab", li + 1, "ceiling"), mp, z, false);
  const open = safeDiff(below, [above]).filter((p) => bounds(p[0] as Pt[]).w > 0.3 && bounds(p[0] as Pt[]).h > 0.3);
  if (open.length) flatTop(m, model, open, z + SLAB, li + 1, "slab", above);
}

function flatTop(m: Mesher, model: BuildingModel, mp: MultiPolygon, z: number, li: number, layer: "roof" | "slab", against?: MultiPolygon) {
  const flatMat = ["roof-gravel", "roof-green", "roof-zinc"].includes(model.finishes.roof) ? model.finishes.roof : "roof-gravel";
  m.cap(m.part(layer, li, flatMat), mp, z + 0.01, true);
  const h = Math.max(0, model.roof.parapet);
  if (h < 0.05) return;
  for (const poly of mp) {
    const ring = openRing(poly[0]);
    if (ring.length < 3) continue;
    let band = safeDiff([ringPoly(ring)], [ringPoly(offsetRing(ring, -0.2))]);
    if (against?.length) band = safeDiff(band, [against]);
    const side = m.part(layer, li, model.finishes.facade), top = m.part(layer, li, model.finishes.joinery);
    m.prism(band, z, z + h - 0.03, side, side, null);
    m.prism(band, z + h - 0.03, z + h, top);
  }
}

function buildRoof(m: Mesher, model: BuildingModel, prints: MultiPolygon[]) {
  const top = prints.length - 1, li = model.levels.length;
  const z = levelElevation(model, top) + model.levels[top].height;
  const { type, overhang, pitch } = model.roof;
  const print = prints[top];
  if (!print.length) return;
  if (type === "flat") {
    const rings = print.map((p) => openRing(p[0]));
    const eave = safeUnion(rings.map((r) => ringPoly(overhang > 0.01 ? offsetRing(r, overhang) : r)));
    const facade = m.part("roof", li, model.finishes.facade);
    m.sides(eave, z, z + SLAB, () => facade);
    m.cap(m.part("roof", li, "ceiling"), eave, z, false);
    flatTop(m, model, eave, z + SLAB, li, "roof");
    return;
  }
  m.cap(m.part("roof", li, "ceiling"), print, z, false);
  // Toiture en pente : on redresse le bâtiment, une couverture par corps, puis on revient au repère d'origine.
  const longest = model.levels[top].walls.reduce((a, b) => (wallFrame(b).len > wallFrame(a).len ? b : a));
  const lu = wallFrame(longest).u;
  let ang = Math.atan2(lu[1], lu[0]) % (Math.PI / 2);
  if (Math.abs(ang) < 0.01 || Math.abs(Math.abs(ang) - Math.PI / 2) < 0.01) ang = 0;
  const rot = (p: Pt, a: number): Pt => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
  const back: Back = (x, h, y) => { const q = rot([x, y], ang); return [q[0], h, q[1]]; };
  for (const poly of print) {
    const ring = openRing(poly[0]).map((p) => rot(p, -ang));
    for (const r of coverRects(ring, 4)) pitched(m, model, r, z, li, type, (Math.tan((pitch * Math.PI) / 180)), overhang, back);
  }
}

type Back = (x: number, h: number, y: number) => V3;
function pitched(m: Mesher, model: BuildingModel, r: Rect, z: number, li: number, type: "gable" | "hip" | "shed", k: number, ov: number, back: Back) {
  const along = r.w >= r.h;
  const L = along ? r.w : r.h, S = along ? r.h : r.w;
  // Repère du corps : s le long du faîtage, c en travers (0 au centre).
  const P = (s: number, c: number, h: number): V3 => along ? back(r.x + s, z + h, r.y + S / 2 + c) : back(r.x + S / 2 + c, z + h, r.y + s);
  const D = (s: number, h: number, c: number): V3 => { const a = P(0, 0, 0), b = P(s, c, h); return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; };
  const cover = m.part("roof", li, model.finishes.roof), fascia = m.part("roof", li, model.finishes.joinery);
  const facade = m.part("roof", li, model.finishes.facade), under = m.part("roof", li, "wood-larch");
  const T = 0.2, half = S / 2, e = half + ov;
  const face = (pts: V3[], uv: [number, number][]) => {
    const low = pts.map((p) => [p[0], p[1] - T, p[2]] as V3);
    if (pts.length === 4) { m.quad(cover, pts[0], pts[1], pts[2], pts[3], uv, [0, 1, 0]); m.quad(under, low[0], low[1], low[2], low[3], uv, [0, -1, 0]); }
    else { m.tri(cover, pts[0], pts[1], pts[2], [0, 1, 0], uv); m.tri(under, low[0], low[1], low[2], [0, -1, 0], uv); }
  };
  const edge = (a: V3, b: V3, out: V3) => m.quad(fascia, a, b, [b[0], b[1] - T, b[2]], [a[0], a[1] - T, a[2]], undefined, out);
  const slope = Math.hypot(1, k);
  if (type === "shed") {
    const h = (c: number) => (c + half) * k * 0.6 + T;
    const a = P(-ov, -e, h(-e)), b = P(L + ov, -e, h(-e)), c = P(L + ov, e, h(e)), d = P(-ov, e, h(e));
    face([a, b, c, d], [[0, 0], [L, 0], [L, S * slope], [0, S * slope]]);
    edge(a, b, D(0, 0, -1)); edge(c, d, D(0, 0, 1)); edge(a, d, D(-1, 0, 0)); edge(b, c, D(1, 0, 0));
    const hi = S * k * 0.6;
    m.quad(facade, P(0, half, 0), P(L, half, 0), P(L, half, hi), P(0, half, hi), undefined, D(0, 0, 1));
    for (const [s, o] of [[0, -1], [L, 1]]) m.tri(facade, P(s, -half, 0), P(s, half, 0), P(s, half, hi), D(o, 0, 0));
    return;
  }
  const H = half * k + T, ridge = H, eaveH = T - ov * k;
  if (type === "gable") {
    for (const s of [-1, 1]) {
      const a = P(-ov, s * e, eaveH), b = P(L + ov, s * e, eaveH), c = P(L + ov, 0, ridge), d = P(-ov, 0, ridge);
      const v = e * slope;
      face([a, b, c, d], [[0, 0], [L + 2 * ov, 0], [L + 2 * ov, v], [0, v]]);
      edge(a, b, D(0, 0, s)); edge(a, d, D(-1, 0, 0)); edge(b, c, D(1, 0, 0));
    }
    for (const [s, o] of [[0, -1], [L, 1]]) m.tri(facade, P(s, -half, 0), P(s, half, 0), P(s, 0, half * k), D(o, 0, 0));
  } else {
    const inset = Math.min(half, L / 2);
    const top = T + inset * k;
    for (const s of [-1, 1]) {
      const a = P(-ov, s * e, eaveH), b = P(L + ov, s * e, eaveH), c = P(L - inset, 0, top), d = P(inset, 0, top);
      face([a, b, c, d], [[0, 0], [L + 2 * ov, 0], [L + ov - inset, e * slope], [ov + inset, e * slope]]);
      edge(a, b, D(0, 0, s));
    }
    for (const [s, x, o] of [[-ov, inset, -1], [L + ov, L - inset, 1]]) {
      const a = P(s, -e, eaveH), b = P(s, e, eaveH);
      face([a, b, P(x, 0, top)], [[0, 0], [2 * e, 0], [e, e * slope]]);
      edge(a, b, D(o, 0, 0));
    }
  }
}

export function siteCenter(model: BuildingModel) {
  const b = bounds(model.levels.flatMap((l) => l.walls.flatMap((w) => [w.a, w.b])));
  const top = levelElevation(model, model.levels.length - 1) + model.levels.at(-1)!.height;
  return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, w: b.w, d: b.h, radius: Math.max(6, Math.hypot(b.w, b.h) / 2), height: top, b };
}

function buildSite(m: Mesher, model: BuildingModel, prints: MultiPolygon[], ground: boolean, trees: boolean, leaves: number, groundSize?: number) {
  const c = siteCenter(model), g = -0.12, R = groundSize ?? Math.max(40, c.radius * 4);
  const pool = model.site.pool;
  const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  if (ground) {
    let mp = safeUnion([ringPoly(rect(c.x - R, c.y - R, 2 * R, 2 * R))]);
    if (pool) mp = safeDiff(mp, [ringPoly(rect(pool.x, pool.y, pool.w, pool.d))]);
    if (prints[0].length) mp = safeDiff(mp, [prints[0]]);
    m.cap(m.part("ground", 0, model.site.ground), mp, g, true);
  }
  if (pool) {
    const { x, y, w, d } = pool, z = 0.02;
    const outer = ringPoly(rect(x - 0.35, y - 0.35, w + 0.7, d + 0.7)), inner = ringPoly(rect(x, y, w, d));
    m.prism(safeDiff([outer], [inner]), g, z, m.part("site", 0, "concrete"));
    const liner = m.part("site", 0, "pool-liner");
    const hole = safeUnion([inner]);
    m.cap(liner, hole, -1.5, true);
    for (const [a, b, n] of [[[x, y], [x + w, y], [0, 1]], [[x + w, y], [x + w, y + d], [-1, 0]], [[x + w, y + d], [x, y + d], [0, -1]], [[x, y + d], [x, y], [1, 0]]] as [Pt, Pt, Pt][])
      m.quad(liner, [a[0], -1.5, a[1]], [b[0], -1.5, b[1]], [b[0], g, b[1]], [a[0], g, a[1]], undefined, [n[0], 0, n[1]]);
    m.cap(m.part("site", 0, "water"), hole, -0.1, true);
  }
  if (trees) model.site.trees.forEach((t, i) => growTree(m, t, g, i, leaves));
}

export { inRing, largestRect };
