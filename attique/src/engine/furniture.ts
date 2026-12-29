/** Ameublement indicatif : donne l'échelle des pièces. Placé contre le mur le plus libre. */
import { CylinderGeometry } from "three";
import { inRing, largestRect, wallFrame, distToWall } from "./geom2d";
import type { Frame, Mesher } from "./mesh";
import type { Level, Pt, Room } from "./schema";

type Side = { f: Frame; w: number; d: number; score: number };
const cyl = new Map<string, CylinderGeometry>();
const cylinder = (r: number, h: number, r2 = r) => {
  const k = `${r}|${h}|${r2}`;
  if (!cyl.has(k)) cyl.set(k, new CylinderGeometry(r2, r, h, 20));
  return cyl.get(k)!;
};

export function furnish(m: Mesher, room: Room, level: Level, li: number, z: number) {
  const r = largestRect(room.polygon);
  if (!r || r.w < 0.8 || r.h < 0.8) return;
  const g = 0.04;
  const c = { x0: r.x + g, y0: r.y + g, x1: r.x + r.w - g, y1: r.y + r.h - g };
  // Quatre côtés possibles ; repère : x le long du mur, y vers l'intérieur de la pièce.
  const sides: Side[] = ([
    [[c.x0, c.y0], [1, 0], [0, 1], r.w - 2 * g, r.h - 2 * g],
    [[c.x1, c.y0], [0, 1], [-1, 0], r.h - 2 * g, r.w - 2 * g],
    [[c.x1, c.y1], [-1, 0], [0, -1], r.w - 2 * g, r.h - 2 * g],
    [[c.x0, c.y1], [0, -1], [1, 0], r.h - 2 * g, r.w - 2 * g],
  ] as [Pt, Pt, Pt, number, number][]).map(([o, u, n, w, d]) => {
    let score = w * 0.35;
    const mid: Pt = [o[0] + (u[0] * w) / 2, o[1] + (u[1] * w) / 2];
    let backed = false;
    for (const wall of level.walls) {
      const f = wallFrame(wall);
      if (Math.abs(f.u[0] * u[0] + f.u[1] * u[1]) < 0.9 || distToWall(mid, wall) > wall.thickness + 0.5) continue;
      backed = true;
      for (const op of wall.openings) {
        const p: Pt = [wall.a[0] + f.u[0] * op.offset, wall.a[1] + f.u[1] * op.offset];
        const t = (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1];
        if (t < -op.width / 2 || t > w + op.width / 2) continue;
        score -= op.kind === "window" ? 0.9 : op.kind === "bay" ? 5 : 3.5;
      }
    }
    // Côté sans mur (espace ouvert) : on n'y adosse rien.
    if (!backed) score -= 12;
    return { f: { o, u, n, z: z + 0.012 }, w, d, score };
  }).sort((a, b) => b.score - a.score);
  const s = sides[0], P = (mat: string) => m.part("furniture", li, mat);
  const { f, w, d } = s;
  const door = (p: Pt, rad: number) => level.walls.some((wl) => {
    const q = wallFrame(wl);
    return wl.openings.some((o) => o.kind !== "window" && Math.hypot(wl.a[0] + q.u[0] * o.offset - p[0], wl.a[1] + q.u[1] * o.offset - p[1]) < rad + o.width / 2);
  });
  const world = (fr: Frame, x: number, y: number): Pt => [fr.o[0] + fr.u[0] * x + fr.n[0] * y, fr.o[1] + fr.u[1] * x + fr.n[1] * y];
  const lamp = (x: number, y: number) => {
    if (door(world(f, x, y), 0.3)) return;
    m.geometry(P("joinery-black"), cylinder(0.14, 0.02), f, x, 0.01, y);
    m.geometry(P("joinery-black"), cylinder(0.012, 1.5), f, x, 0.75, y);
    m.geometry(P("fabric-white"), cylinder(0.2, 0.26, 0.15), f, x, 1.6, y);
  };
  const table = (cx: number, cy: number, L: number, l: number, seats: number) => {
    const T = P("floor-oak"), S = P("fabric-linen"), K = P("joinery-black");
    m.soft(T, f, cx - L / 2, cx + L / 2, 0.71, 0.75, cy - l / 2, cy + l / 2, 0.015);
    for (const sx of [-1, 1]) m.box(K, f, cx + sx * (L / 2 - 0.25) - 0.03, cx + sx * (L / 2 - 0.25) + 0.03, 0, 0.71, cy - l * 0.32, cy + l * 0.32);
    for (let i = 0; i < seats; i++) for (const sy of [-1, 1]) {
      const x = cx - L / 2 + (L * (i + 0.5)) / seats, y = cy + sy * (l / 2 + 0.16);
      m.soft(S, f, x - 0.22, x + 0.22, 0.42, 0.48, y - 0.22, y + 0.22, 0.025);
      const by = y + sy * 0.2;
      m.soft(S, f, x - 0.21, x + 0.21, 0.5, 0.84, by - 0.02, by + 0.02, 0.018);
      for (const [a, b] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) m.box(K, f, x + a - 0.012, x + a + 0.012, 0, 0.42, y + b - 0.012, y + b + 0.012);
    }
  };

  switch (room.type) {
    case "living": {
      const L = Math.min(2.7, w - 0.4);
      if (L < 1.4 || d < 2.2) return;
      const x = Math.min(w - L - 0.2, Math.max(0.2, w * 0.3 - L / 2)), F = P("fabric-linen"), y0 = 0.1;
      m.box(P("fabric-blue"), f, x - 0.3, x + L + 0.3, 0, 0.012, 0.55, Math.min(d - 0.4, 2.7));
      m.soft(F, f, x, x + L, 0.1, 0.42, y0, y0 + 0.95, 0.06);
      m.soft(F, f, x, x + L, 0.4, 0.8, y0, y0 + 0.24, 0.08);
      for (const a of [x, x + L - 0.2]) m.soft(F, f, a, a + 0.2, 0.12, 0.6, y0, y0 + 0.95, 0.06);
      for (let i = 0; i < 3; i++) { const cw = (L - 0.4) / 3; m.soft(F, f, x + 0.2 + i * cw + 0.01, x + 0.2 + (i + 1) * cw - 0.01, 0.4, 0.54, y0 + 0.2, y0 + 0.93, 0.05); }
      m.soft(P("fabric-blue"), f, x + 0.28, x + 0.72, 0.54, 0.92, y0 + 0.26, y0 + 0.4, 0.06);
      m.soft(P("floor-walnut"), f, x + L / 2 - 0.6, x + L / 2 + 0.6, 0.26, 0.32, 1.5, 2.1, 0.02);
      for (const a of [-0.45, 0.45]) m.box(P("joinery-black"), f, x + L / 2 + a - 0.02, x + L / 2 + a + 0.02, 0, 0.26, 1.58, 2.02);
      lamp(x + L + 0.35, 0.45);
      if (d > 3.6 && w > 5.4) table(Math.min(w - 1.5, x + L + 2.1), d / 2, 2, 0.95, 3);
      else if (d > 6.5 && w > 3) table(w / 2, d - 2.4, 2, 0.95, 3);
      if (d > 3 && d <= 6.5) m.soft(P("wood-dark"), f, x + 0.3, x + L - 0.3, 0.1, 0.45, d - 0.45, d - 0.03, 0.01);
      break;
    }
    case "dining":
      if (Math.min(w, d) > 2.2) table(w / 2, d / 2, Math.min(2.2, w - 1.2), 0.95, w > 3.4 ? 3 : 2);
      break;
    case "kitchen": {
      const L = Math.min(w, 4.2), F = P("joinery-sage"), T = P("concrete-dark");
      if (d < 1.4) return;
      m.box(F, f, 0, L, 0.1, 0.86, 0, 0.6); m.box(T, f, 0, L, 0.86, 0.9, 0, 0.63); m.box(P("joinery-black"), f, 0, L, 0, 0.1, 0.04, 0.55);
      for (let x = 0.6; x < L; x += 0.6) m.box(P("joinery-black"), f, x - 0.004, x + 0.004, 0.1, 0.86, 0.598, 0.603);
      m.box(F, f, 0, 0.62, 0.9, 2.15, 0, 0.6);
      m.box(P("joinery-black"), f, L * 0.55, L * 0.55 + 0.58, 0.9, 0.908, 0.06, 0.56);
      m.box(P("steel"), f, L * 0.3, L * 0.3 + 0.5, 0.9, 0.904, 0.1, 0.5);
      if (d > 3 && L > 2.4) {
        const a = L / 2 - 1.1, y = 1.65;
        m.box(P("floor-oak"), f, a, a + 2.2, 0, 0.88, y, y + 0.8); m.box(T, f, a - 0.02, a + 2.22, 0.88, 0.92, y - 0.02, y + 1.02);
        for (let i = 0; i < 3; i++) { m.geometry(P("fabric-linen"), cylinder(0.18, 0.05), f, a + 0.4 + i * 0.7, 0.67, y + 1.12); m.geometry(P("joinery-black"), cylinder(0.02, 0.65), f, a + 0.4 + i * 0.7, 0.325, y + 1.12); }
      }
      break;
    }
    case "bedroom": {
      const bw = w > 2.6 && Math.min(w, d) > 2.5 ? 1.6 : 0.9, bl = 2.05;
      if (w < bw + 0.1 || d < bl + 0.4) return;
      const x = bw > 1 ? w / 2 - bw / 2 : 0.1;
      m.box(P("fabric-linen"), f, x - 0.35, x + bw + 0.35, 0, 0.012, 0.8, Math.min(d - 0.15, 2.5));
      m.soft(P("floor-oak"), f, x - 0.04, x + bw + 0.04, 0.12, 0.3, 0.06, bl + 0.05, 0.02);
      m.soft(P("fabric-linen"), f, x - 0.08, x + bw + 0.08, 0.1, 1.05, 0, 0.09, 0.03);
      m.soft(P("fabric-white"), f, x, x + bw, 0.28, 0.5, 0.09, bl, 0.07);
      m.soft(P("fabric-blue"), f, x - 0.03, x + bw + 0.03, 0.32, 0.54, 0.95, bl + 0.03, 0.06);
      for (let i = 0; i < (bw > 1 ? 2 : 1); i++) m.soft(P("fabric-white"), f, x + 0.1 + i * 0.76, x + 0.72 + i * 0.76, 0.48, 0.62, 0.15, 0.55, 0.06);
      if (bw > 1) for (const a of [x - 0.5, x + bw + 0.08]) if (a > 0 && a + 0.42 < w) {
        m.soft(P("wood-dark"), f, a, a + 0.42, 0.12, 0.46, 0.02, 0.4, 0.015);
        m.geometry(P("fabric-white"), cylinder(0.11, 0.18, 0.08), f, a + 0.21, 0.62, 0.2);
      }
      const o = sides[1];
      if (o.w > 1.8 && o.score > -2 && d > 3) m.box(P("joinery-white"), o.f, o.w - 1.7, o.w - 0.1, 0, 2.2, 0, 0.55);
      break;
    }
    case "bathroom": {
      const K = P("ceramic");
      if (w > 1.7 && d > 1.4) { m.soft(K, f, w - 1.72, w - 0.02, 0, 0.56, 0.02, 0.74, 0.08); m.soft(P("pool-liner"), f, w - 1.6, w - 0.14, 0.5, 0.565, 0.13, 0.63, 0.03); }
      const v = sides[1], L = Math.min(1.1, v.w - 0.1);
      if (L > 0.5) { m.box(P("floor-oak"), v.f, 0.05, 0.05 + L, 0.35, 0.8, 0, 0.46); m.soft(K, v.f, 0.03, 0.07 + L, 0.8, 0.88, 0, 0.48, 0.02); m.box(P("steel"), v.f, 0.1, L, 1.1, 1.9, 0, 0.02); }
      break;
    }
    case "wc": {
      const K = P("ceramic"), x = w / 2;
      m.soft(K, f, x - 0.18, x + 0.18, 0.08, 0.42, 0.12, 0.62, 0.1); m.box(P("joinery-white"), f, x - 0.35, x + 0.35, 0, 1.1, 0, 0.14);
      break;
    }
    case "office": {
      const L = Math.min(1.6, w - 0.2);
      if (L < 0.9 || d < 1.5) return;
      const x = w / 2 - L / 2;
      m.soft(P("floor-oak"), f, x, x + L, 0.71, 0.75, 0.02, 0.76, 0.012);
      for (const a of [x + 0.05, x + L - 0.09]) m.box(P("joinery-black"), f, a, a + 0.04, 0, 0.71, 0.1, 0.7);
      m.box(P("joinery-black"), f, x + L / 2 - 0.35, x + L / 2 + 0.35, 0.9, 1.3, 0.15, 0.18);
      m.soft(P("fabric-blue"), f, w / 2 - 0.25, w / 2 + 0.25, 0.44, 0.52, 0.85, 1.35, 0.04); m.soft(P("fabric-blue"), f, w / 2 - 0.23, w / 2 + 0.23, 0.55, 1.05, 1.3, 1.36, 0.03);
      m.geometry(P("joinery-black"), cylinder(0.03, 0.44), f, w / 2, 0.22, 1.1);
      break;
    }
    case "laundry": {
      const n = Math.min(2, Math.floor(w / 0.65));
      for (let i = 0; i < n; i++) { m.soft(P("ceramic"), f, i * 0.63 + 0.02, i * 0.63 + 0.62, 0, 0.85, 0.02, 0.6, 0.02); }
      break;
    }
    case "hall":
      if (w > 1.8 && d > 1.6 && s.score > 0) m.soft(P("floor-walnut"), f, w / 2 - 0.6, w / 2 + 0.6, 0.7, 0.76, 0, 0.32, 0.01);
      break;
  }
}
export { inRing };
