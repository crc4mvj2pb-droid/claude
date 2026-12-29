/** Accumulateur de maillages, sans dépendance au rendu : utilisé par le viewer, les exports et le worker Cycles. */
import { ShapeUtils, Vector2, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { MultiPolygon } from "./geom2d";
import { openRing, signedArea } from "./geom2d";
import type { Pt } from "./schema";

export type Layer = "walls" | "floor" | "slab" | "roof" | "openings" | "furniture" | "site" | "trees" | "ground";
export type Part = {
  key: string; layer: Layer; level: number; material: string;
  positions: number[]; normals: number[]; uvs: number[]; indices: number[];
};
export type V3 = [number, number, number];

/** Repère local posé dans le plan : origine, axe u, axe n (perpendiculaire), altitude. */
export type Frame = { o: Pt; u: Pt; n: Pt; z: number };
export const at = (f: Frame, x: number, h: number, y: number): V3 =>
  [f.o[0] + f.u[0] * x + f.n[0] * y, f.z + h, f.o[1] + f.u[1] * x + f.n[1] * y];

const roundedCache = new Map<string, BufferGeometry>();

export class Mesher {
  parts = new Map<string, Part>();

  /** `side` sépare les faces intérieures des façades de même matière : elles ne reçoivent pas la même lumière. */
  part(layer: Layer, level: number, material: string, side?: "in"): Part {
    const key = `${layer}|${level}|${material}${side ? `|${side}` : ""}`;
    let p = this.parts.get(key);
    if (!p) this.parts.set(key, (p = { key, layer, level, material, positions: [], normals: [], uvs: [], indices: [] }));
    return p;
  }

  /** Quadrilatère a-b-c-d ; `flip` oriente la face selon `want` si fourni. */
  quad(p: Part, a: V3, b: V3, c: V3, d: V3, uv?: [number, number][], want?: V3) {
    const e: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f: V3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n: V3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const L = Math.hypot(...n) || 1;
    n = [n[0] / L, n[1] / L, n[2] / L];
    let v = [a, b, c, d];
    let t = uv ?? [[0, 0], [Math.hypot(...e), 0], [Math.hypot(...e), Math.hypot(...f)], [0, Math.hypot(...f)]];
    if (want && n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) {
      v = [a, d, c, b]; t = [t[0], t[3], t[2], t[1]]; n = [-n[0], -n[1], -n[2]];
    }
    const i = p.positions.length / 3;
    for (let k = 0; k < 4; k++) { p.positions.push(...v[k]); p.normals.push(...n); p.uvs.push(...t[k]); }
    p.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  tri(p: Part, a: V3, b: V3, c: V3, want: V3, uv?: [number, number][]) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const L = Math.hypot(n[0], n[1], n[2]) || 1;
    n = n.map((k) => k / L);
    let v = [a, b, c], t = uv ?? v.map((q) => [Math.abs(n[0]) > Math.abs(n[2]) ? q[2] : q[0], q[1]]);
    if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) { v = [a, c, b]; t = [t[0], t[2], t[1]]; n = n.map((k) => -k); }
    const i = p.positions.length / 3;
    for (let k = 0; k < 3; k++) { p.positions.push(...v[k]); p.normals.push(...n); p.uvs.push(...t[k]); }
    p.indices.push(i, i + 1, i + 2);
  }

  /** Face horizontale à l'altitude z. */
  cap(p: Part, mp: MultiPolygon, z: number, up: boolean) {
    for (const poly of mp) {
      const outer = openRing(poly[0]);
      const holes = poly.slice(1).map(openRing).filter((h) => h.length > 2);
      if (outer.length < 3) continue;
      if (signedArea(outer) < 0) outer.reverse();
      holes.forEach((h) => signedArea(h) > 0 && h.reverse());
      const v = (r: Pt[]) => r.map((q) => new Vector2(q[0], q[1]));
      const tris = ShapeUtils.triangulateShape(v(outer), holes.map(v));
      const pts = [...outer, ...holes.flat()];
      const base = p.positions.length / 3;
      for (const q of pts) { p.positions.push(q[0], z, q[1]); p.normals.push(0, up ? 1 : -1, 0); p.uvs.push(q[0], q[1]); }
      for (const [a, b, c] of tris) {
        const A = pts[a], B = pts[b], C = pts[c];
        const s = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
        // x,z direct (s > 0) => normale vers le bas en repère y-haut.
        if (s > 0 === up) p.indices.push(base + a, base + c, base + b); else p.indices.push(base + a, base + b, base + c);
      }
    }
  }

  /** Faces verticales d'un multipolygone ; `pick` choisit la matière de chaque arête. */
  sides(mp: MultiPolygon, z0: number, z1: number, pick: (mid: Pt, normal: Pt) => Part | null) {
    for (const poly of mp) poly.forEach((ringIn, ri) => {
      let ring = openRing(ringIn);
      if (ring.length < 3) return;
      if (signedArea(ring) > 0 !== (ri === 0)) ring = ring.reverse();
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 1e-4) continue;
        const u: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n: Pt = [u[1], -u[0]];
        const p = pick([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n);
        if (!p) continue;
        const ua = a[0] * u[0] + a[1] * u[1], ub = ua + L;
        this.quad(p, [a[0], z0, a[1]], [b[0], z0, b[1]], [b[0], z1, b[1]], [a[0], z1, a[1]],
          [[ua, z0], [ub, z0], [ub, z1], [ua, z1]], [n[0], 0, n[1]]);
      }
    });
  }

  prism(mp: MultiPolygon, z0: number, z1: number, side: Part, top: Part = side, bottom: Part | null = side) {
    this.sides(mp, z0, z1, () => side);
    this.cap(top, mp, z1, true);
    if (bottom) this.cap(bottom, mp, z0, false);
  }

  /** Boîte dans un repère local : x le long de u, y le long de n, h en hauteur. */
  box(p: Part, f: Frame, x0: number, x1: number, h0: number, h1: number, y0: number, y1: number) {
    const q = (x: number, h: number, y: number) => at(f, x, h, y);
    const N = (x: number, y: number): V3 => [f.u[0] * x + f.n[0] * y, 0, f.u[1] * x + f.n[1] * y];
    const w = x1 - x0, h = h1 - h0, d = y1 - y0;
    if (w <= 0 || h <= 0 || d <= 0) return;
    const uv = (a: number, b: number): [number, number][] => [[0, 0], [a, 0], [a, b], [0, b]];
    this.quad(p, q(x0, h0, y1), q(x1, h0, y1), q(x1, h1, y1), q(x0, h1, y1), uv(w, h), N(0, 1));
    this.quad(p, q(x0, h0, y0), q(x1, h0, y0), q(x1, h1, y0), q(x0, h1, y0), uv(w, h), N(0, -1));
    this.quad(p, q(x0, h0, y0), q(x0, h0, y1), q(x0, h1, y1), q(x0, h1, y0), uv(d, h), N(-1, 0));
    this.quad(p, q(x1, h0, y0), q(x1, h0, y1), q(x1, h1, y1), q(x1, h1, y0), uv(d, h), N(1, 0));
    this.quad(p, q(x0, h1, y0), q(x1, h1, y0), q(x1, h1, y1), q(x0, h1, y1), uv(w, d), [0, 1, 0]);
    this.quad(p, q(x0, h0, y0), q(x1, h0, y0), q(x1, h0, y1), q(x0, h0, y1), uv(w, d), [0, -1, 0]);
  }

  /** Boîte aux arêtes adoucies : mobilier. */
  soft(p: Part, f: Frame, x0: number, x1: number, h0: number, h1: number, y0: number, y1: number, r = 0.05) {
    const w = x1 - x0, h = h1 - h0, d = y1 - y0;
    const rr = Math.min(r, w / 2.1, h / 2.1, d / 2.1);
    const k = [w, h, d, rr].map((v) => v.toFixed(3)).join();
    let g = roundedCache.get(k);
    if (!g) roundedCache.set(k, (g = new RoundedBoxGeometry(w, h, d, 2, rr)));
    this.geometry(p, g, f, (x0 + x1) / 2, (h0 + h1) / 2, (y0 + y1) / 2);
  }

  geometry(p: Part, g: BufferGeometry, f: Frame, x: number, h: number, y: number) {
    const pos = g.getAttribute("position"), nor = g.getAttribute("normal"), uv = g.getAttribute("uv");
    const base = p.positions.length / 3;
    for (let i = 0; i < pos.count; i++) {
      p.positions.push(...at(f, x + pos.getX(i), h + pos.getY(i), y + pos.getZ(i)));
      const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
      p.normals.push(f.u[0] * nx + f.n[0] * nz, ny, f.u[1] * nx + f.n[1] * nz);
      p.uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    // Un repère (u, haut, n) indirect inverse l'orientation des triangles.
    const flip = f.u[0] * f.n[1] - f.u[1] * f.n[0] < 0;
    const ix = g.index;
    const count = ix ? ix.count : pos.count;
    for (let i = 0; i < count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => base + (ix ? ix.getX(i + k) : i + k));
      if (flip) p.indices.push(a, c, b); else p.indices.push(a, b, c);
    }
  }

  list() { return [...this.parts.values()].filter((p) => p.indices.length); }
}
