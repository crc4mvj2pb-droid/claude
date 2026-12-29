/** Arbres procéduraux légers : branches coniques et feuilles réelles, sans texture. */
import type { Mesher, V3 } from "./mesh";
import type { Site } from "./schema";

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function growTree(m: Mesher, t: Site["trees"][number], ground: number, seed: number, density: number) {
  const r = rng(seed * 7919 + Math.round(t.x * 13 + t.y * 7) + 11);
  const bark = m.part("trees", 0, t.kind === "birch" ? "bark-birch" : "bark");
  const leaf = m.part("trees", 0, t.kind === "pine" ? "needle" : t.kind === "birch" ? "leaf-light" : "leaf");
  const tips: { p: V3; s: number }[] = [];

  const limb = (a: V3, b: V3, ra: number, rb: number) => {
    const d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const x = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), y = cross(d, x), k = 6;
    const ring = (c: V3, q: number, i: number): V3 => add(add(c, x, Math.cos((i / k) * 6.2832) * q), y, Math.sin((i / k) * 6.2832) * q);
    for (let i = 0; i < k; i++) {
      const c = Math.cos(((i + 0.5) / k) * 6.2832), s = Math.sin(((i + 0.5) / k) * 6.2832);
      m.quad(bark, ring(a, ra, i), ring(a, ra, i + 1), ring(b, rb, i + 1), ring(b, rb, i), undefined, [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s]);
    }
  };
  const branch = (a: V3, d: V3, len: number, rad: number, depth: number) => {
    const b = add(a, d, len);
    limb(a, b, rad, rad * 0.62);
    if (depth >= 2) tips.push({ p: add(a, d, len * 0.55), s: len * 0.75 });
    if (depth >= 4) { tips.push({ p: b, s: len }); return; }
    const n = depth === 0 ? 4 : 3;
    const phase = r() * 6.28;
    for (let i = 0; i < n; i++) {
      const az = phase + (i / n) * 6.2832 + (r() - 0.5) * 0.7, tilt = (depth === 0 ? 0.55 : 0.62) + r() * 0.35;
      const x = norm(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), y = cross(d, x);
      const s = Math.sin(tilt), c = Math.cos(tilt);
      const nd = norm([d[0] * c + (x[0] * Math.cos(az) + y[0] * Math.sin(az)) * s, d[1] * c + (x[1] * Math.cos(az) + y[1] * Math.sin(az)) * s + 0.12, d[2] * c + (x[2] * Math.cos(az) + y[2] * Math.sin(az)) * s]);
      branch(b, nd, len * (0.66 + r() * 0.16), rad * 0.58, depth + 1);
    }
  };
  const blade = (p: V3, s: number, aspect: number, dir?: V3) => {
    const d = dir ?? norm([r() - 0.5, r() * 0.7 - 0.25, r() - 0.5]);
    const x = norm(cross(d, [r() - 0.5, 1, r() - 0.5]));
    m.quad(leaf, p, add(add(p, d, s * 0.5), x, s * aspect), add(p, d, s), add(add(p, d, s * 0.5), x, -s * aspect), [[0, 0], [1, 0], [1, 1], [0, 1]], [d[0] * 0.2, 1, d[2] * 0.2]);
  };

  const base: V3 = [t.x, ground, t.y];
  if (t.kind === "pine") {
    const H = t.h, top: V3 = [t.x, ground + H, t.y];
    limb(base, top, H * 0.022, 0.015);
    const tiers = Math.round(H * 2.6);
    for (let i = 0; i < tiers; i++) {
      const k = i / tiers, z = H * (0.12 + 0.86 * k), len = H * 0.24 * (1 - k) ** 0.85 + 0.12, n = 7;
      for (let j = 0; j < n; j++) {
        const az = i * 2.4 + (j / n) * 6.2832 + r() * 0.3;
        const d = norm([Math.cos(az), -0.28 - 0.2 * (1 - k), Math.sin(az)]);
        const a: V3 = [t.x, ground + z, t.y];
        limb(a, add(a, d, len), 0.018, 0.004);
        const c = Math.round(len * 46 * density);
        for (let q = 0; q < c; q++) {
          const u = 0.12 + 0.88 * r(), side = r() < 0.5 ? -1 : 1;
          const o = norm([d[0] - d[2] * side * 1.1, d[1] - 0.15 + (r() - 0.5) * 0.5, d[2] + d[0] * side * 1.1]);
          blade(add(a, d, len * u), 0.14 + 0.2 * (1 - u) + r() * 0.08, 0.12, o);
        }
      }
    }
    return;
  }
  const slim = t.kind === "birch";
  branch(base, norm([(r() - 0.5) * 0.08, 1, (r() - 0.5) * 0.08]), t.h * (slim ? 0.32 : 0.25), t.h * (slim ? 0.012 : 0.02), 0);
  const per = Math.max(3, Math.round((slim ? 14 : 22) * density));
  const size = (slim ? 0.15 : 0.2) * Math.sqrt(1 / Math.min(1.8, density)) * Math.sqrt(t.h / 6);
  for (const tip of tips) for (let i = 0; i < per; i++) {
    const q: V3 = [(r() + r() - 1) * tip.s * 1.15, (r() + r() - 1) * tip.s * 0.9, (r() + r() - 1) * tip.s * 1.15];
    blade(add(tip.p, q), size * (0.7 + r() * 0.7), 0.32);
  }
}
