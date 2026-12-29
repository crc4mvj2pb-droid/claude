/** Relevé brut (vision ou géométrie) -> BuildingModel valide : redressement, accrochage, bornes, contrôles. */
import { area, bounds, dist, footprint, openRing, wallFrame } from "../../engine/geom2d";
import { BuildingModel, type Level, type Opening, type PlanRef, type Pt, type Room, type Roof, type Wall } from "../../engine/schema";
import { STYLES } from "../../lib/styles";

export class AnalysisError extends Error {}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function cleanLevel(level: Level): Level {
  let walls = level.walls.filter((w) => dist(w.a, w.b) > 0.25).map((w) => ({ ...w, a: [...w.a] as Pt, b: [...w.b] as Pt, thickness: clamp(w.thickness, 0.06, 0.8) }));
  // Horizontales et verticales à moins de 3° près.
  for (const w of walls) {
    const dx = Math.abs(w.a[0] - w.b[0]), dy = Math.abs(w.a[1] - w.b[1]);
    if (dy && dy < dx * 0.052) w.a[1] = w.b[1] = (w.a[1] + w.b[1]) / 2;
    else if (dx && dx < dy * 0.052) w.a[0] = w.b[0] = (w.a[0] + w.b[0]) / 2;
  }
  // Extrémités voisines confondues.
  const ends = walls.flatMap((w) => [[w, "a"], [w, "b"]] as [Wall, "a" | "b"][]);
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
    const [w, e] = ends[i], [v, f] = ends[j];
    if (w === v) continue;
    const d = dist(w[e], v[f]), tol = Math.max(w.thickness, v.thickness) * 0.9;
    if (d < 1e-6 || d > tol) continue;
    const uw = wallFrame(w).u, uv = wallFrame(v).u, det = uw[0] * uv[1] - uw[1] * uv[0];
    if (Math.abs(det) > 0.2) {
      // Intersection des axes : chaque mur garde sa direction.
      const s = ((v[f][0] - w[e][0]) * uv[1] - (v[f][1] - w[e][1]) * uv[0]) / det;
      const p: Pt = [w[e][0] + uw[0] * s, w[e][1] + uw[1] * s];
      if (dist(p, w[e]) < tol * 1.5) { w[e] = p; v[f] = [...p]; }
    }
  }
  walls = walls.filter((w) => dist(w.a, w.b) > 0.2).map((w) => {
    const len = dist(w.a, w.b), used: [number, number][] = [];
    const openings = [...w.openings].sort((p, q) => p.offset - q.offset).flatMap((o): Opening[] => {
      const width = clamp(o.width, 0.4, Math.min(14, len - 0.1));
      if (width < 0.35 || len < 0.5) return [];
      const offset = clamp(o.offset, width / 2 + 0.05, len - width / 2 - 0.05), r: [number, number] = [offset - width / 2, offset + width / 2];
      if (used.some((u) => r[0] < u[1] - 0.02 && r[1] > u[0] + 0.02)) return [];
      used.push(r);
      const sill = clamp(o.sill, 0, level.height - 0.5);
      return [{ ...o, width, offset, sill, height: clamp(o.height, 0.3, level.height - sill - 0.05) }];
    });
    return { ...w, openings };
  });
  const rooms = level.rooms.filter((r) => area(r.polygon) > 0.5);
  return { ...level, walls, rooms };
}

export function assemble(p: { name: string; levels: Level[]; style: string; roof?: string; sources: PlanRef[]; assumptions: string[]; finishes?: Partial<BuildingModel["finishes"]>; pitch?: number }): BuildingModel {
  const levels = p.levels.map(cleanLevel).filter((l) => l.walls.length >= 3);
  if (!levels.length) throw new AnalysisError("Le document n'a pas permis de tracer des murs cohérents.");
  const ground = footprint(levels[0].walls), surface = ground.reduce((s, g) => s + area(openRing(g[0])), 0);
  if (surface < 6) throw new AnalysisError("Le contour du bâtiment n'est pas fermé. Vérifiez que le plan est entier et lisible.");
  // Recentrage : le coin haut gauche du rez-de-chaussée devient l'origine.
  const b = bounds(ground.flatMap((g) => openRing(g[0])));
  const mv = (q: Pt): Pt => [+(q[0] - b.x0).toFixed(3), +(q[1] - b.y0).toFixed(3)];
  const moved = levels.map((l) => ({ ...l, walls: l.walls.map((w) => ({ ...w, a: mv(w.a), b: mv(w.b) })), rooms: l.rooms.map((r) => ({ ...r, polygon: r.polygon.map(mv) })) }));
  const style = STYLES[p.style] ?? STYLES.contemporain;
  const roof: Roof = { ...style.roof, ...(p.roof && ["flat", "gable", "hip", "shed"].includes(p.roof) ? { type: p.roof as Roof["type"] } : {}), ...(p.pitch ? { pitch: clamp(p.pitch, 5, 60) } : {}) };
  const { w, h } = b, r = Math.hypot(w, h) / 2 + 4;
  return BuildingModel.parse({
    version: 1, name: p.name, levels: moved, roof, finishes: { ...style.finishes, ...p.finishes },
    volumes: [], sources: p.sources.map((s) => ({ ...s, origin: mv(s.origin) })), assumptions: p.assumptions.slice(0, 30),
    site: { ground: style.ground, pool: null, trees: [
      { x: w / 2 - r * 1.05, y: h / 2 - r * 0.5, h: 7.5, kind: "round" }, { x: w / 2 + r * 1.1, y: h / 2 - r * 0.7, h: 8.5, kind: "round" },
      { x: w / 2 + r * 1.15, y: h / 2 + r * 0.45, h: 6.5, kind: "birch" }, { x: w / 2 - r * 0.2, y: h / 2 - r * 1.2, h: 9, kind: "round" },
    ] },
  } satisfies BuildingModel);
}
export type { Room };
