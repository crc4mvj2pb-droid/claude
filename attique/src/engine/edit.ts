/** Opérations d'édition : fonctions qui modifient un brouillon du modèle. Aucune dépendance à l'interface. */
import { bounds, wallFrame, wallQuad } from "./geom2d";
import { uid, type BuildingModel, type Level, type Opening, type Pt, type Wall } from "./schema";

export const OPENING_DEFAULTS: Record<Opening["kind"], Pick<Opening, "width" | "sill" | "height">> = {
  window: { width: 1.2, sill: 0.95, height: 1.25 }, bay: { width: 2.8, sill: 0, height: 2.25 }, door: { width: 0.83, sill: 0, height: 2.05 },
  entrance: { width: 1, sill: 0, height: 2.2 }, garage: { width: 2.5, sill: 0, height: 2.1 }, passage: { width: 1.2, sill: 0, height: 2.3 },
};
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(a, b), Math.max(a, v));
const MARGIN = 0.08;

/** Largeurs libres le long d'un mur, hors ouvertures existantes. */
export function freeSpans(w: Wall, except?: string): [number, number][] {
  const { len } = wallFrame(w), out: [number, number][] = [];
  let t = MARGIN;
  for (const o of w.openings.filter((q) => q.id !== except).sort((a, b) => a.offset - b.offset)) { const s = o.offset - o.width / 2 - MARGIN; if (s - t > 0.3) out.push([t, s]); t = Math.max(t, o.offset + o.width / 2 + MARGIN); }
  if (len - MARGIN - t > 0.3) out.push([t, len - MARGIN]);
  return out;
}

export function addOpening(level: Level, wallId: string, kind: Opening["kind"]): string | null {
  const w = level.walls.find((q) => q.id === wallId);
  if (!w) return null;
  const span = freeSpans(w).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0], d = OPENING_DEFAULTS[kind];
  if (!span || span[1] - span[0] < 0.5) return null;
  const o: Opening = { id: uid("o"), kind, offset: (span[0] + span[1]) / 2, width: Math.min(d.width, span[1] - span[0]), sill: d.sill, height: Math.min(d.height, level.height - d.sill - 0.1) };
  w.openings.push(o);
  return o.id;
}

/** Applique une modification en restant dans le mur et sans chevaucher les ouvertures voisines. */
export function setOpening(level: Level, wallId: string, id: string, patch: Partial<Opening>) {
  const w = level.walls.find((q) => q.id === wallId), o = w?.openings.find((q) => q.id === id);
  if (!w || !o) return;
  const spans = freeSpans(w, id), span = spans.find(([a, b]) => o.offset >= a && o.offset <= b) ?? spans[0];
  if (!span) return;
  Object.assign(o, patch);
  if (patch.kind) { const d = OPENING_DEFAULTS[patch.kind]; o.sill = d.sill; o.height = d.height; }
  o.width = clamp(o.width, 0.4, Math.min(14, span[1] - span[0]));
  o.offset = clamp(o.offset, span[0] + o.width / 2, span[1] - o.width / 2);
  o.sill = clamp(o.sill, 0, level.height - 0.5);
  o.height = clamp(o.height, 0.3, level.height - o.sill - 0.05);
}

/** Déplace un mur parallèlement à lui-même ; les murs raccordés et les pièces suivent. */
export function moveWall(level: Level, wallId: string, delta: number): boolean {
  const w = level.walls.find((q) => q.id === wallId);
  if (!w || !delta) return false;
  const { len, u, n } = wallFrame(w), a0 = w.a, reach = w.thickness / 2 + 0.06, v: Pt = [n[0] * delta, n[1] * delta];
  const on = (p: Pt, tol: number) => { const dx = p[0] - a0[0], dy = p[1] - a0[1], t = dx * u[0] + dy * u[1]; return Math.abs(dx * n[0] + dy * n[1]) <= tol && t > -tol && t < len + tol; };
  const add = (p: Pt): Pt => [p[0] + v[0], p[1] + v[1]];
  const next: { q: Wall; a: Pt; b: Pt; shift: number }[] = [];
  for (const q of level.walls) {
    if (q === w) continue;
    const a = on(q.a, reach) ? add(q.a) : q.a, b = on(q.b, reach) ? add(q.b) : q.b;
    if (a === q.a && b === q.b) continue;
    const f = wallFrame(q), g = wallFrame({ a, b });
    // Refuse un déplacement qui écraserait un mur voisin ou ses ouvertures.
    const shift = (a[0] - q.a[0]) * f.u[0] + (a[1] - q.a[1]) * f.u[1];
    if (g.len < 0.3 || g.u[0] * f.u[0] + g.u[1] * f.u[1] < 0.98 || q.openings.some((o) => o.offset - shift - o.width / 2 < 0 || o.offset - shift + o.width / 2 > g.len)) return false;
    next.push({ q, a, b, shift });
  }
  for (const { q, a, b, shift } of next) { q.a = a; q.b = b; q.openings.forEach((o) => { o.offset -= shift; }); }
  for (const r of level.rooms) r.polygon = r.polygon.map((p) => (on(p, reach + 0.04) ? add(p) : p));
  w.a = add(w.a); w.b = add(w.b);
  return true;
}
export function removeWall(level: Level, wallId: string) { level.walls = level.walls.filter((w) => w.id !== wallId); }

export function addLevel(m: BuildingModel) {
  if (m.levels.length >= 12) return;
  const src = m.levels[m.levels.length - 1], c = structuredClone(src), n = m.levels.length;
  const flip: Partial<Record<Opening["kind"], Opening["kind"]>> = { entrance: "window", garage: "window", bay: "window" };
  m.levels.push({
    ...c, id: uid("n"), name: `Étage ${n}`, height: Math.min(c.height, 2.6),
    walls: c.walls.map((w) => ({ ...w, id: uid("w"), openings: w.openings.map((o) => { const k = n === 1 ? flip[o.kind] : undefined; const kind = k ?? o.kind, sill = k ? 0.95 : o.sill; return { ...o, id: uid("o"), kind, sill, height: Math.min(k ? 1.25 : o.height, Math.min(c.height, 2.6) - sill - 0.1) }; }) })),
    rooms: c.rooms.map((r) => ({ ...r, id: uid("r"), ...(n === 1 && ["living", "kitchen", "dining", "garage", "hall"].includes(r.type) ? { type: "bedroom" as const, name: "Chambre" } : {}) })),
  });
}
export function removeTopLevel(m: BuildingModel) {
  if (m.levels.length < 2) return;
  const gone = m.levels.pop()!;
  m.sources = m.sources.filter((s) => s.levelId !== gone.id);
  m.volumes = m.volumes.filter((v) => v.layer !== "roof");
}
export function setLevelHeight(l: Level, h: number) {
  l.height = clamp(h, 2, 6);
  for (const w of l.walls) for (const o of w.openings) { o.sill = Math.min(o.sill, l.height - 0.5); o.height = Math.min(o.height, l.height - o.sill - 0.05); }
}

/** Emprise hors tout, épaisseur des murs comprise. */
export const houseBounds = (m: BuildingModel) => bounds(m.levels.flatMap((l) => l.walls.flatMap((w) => wallQuad(w, l.walls))));

/** Corrige l'échelle : tout ce qui a été mesuré sur le plan suit, les hauteurs ne bougent pas. */
export function rescale(m: BuildingModel, width: number) {
  const now = houseBounds(m).w, k = width / now;
  if (!Number.isFinite(k) || k < 0.05 || k > 20) return;
  const s = (p: Pt): Pt => [p[0] * k, p[1] * k];
  for (const l of m.levels) {
    for (const w of l.walls) { w.a = s(w.a); w.b = s(w.b); w.thickness = clamp(w.thickness * k, 0.05, 1); w.openings.forEach((o) => { o.offset *= k; o.width = clamp(o.width * k, 0.3, 14); }); }
    for (const r of l.rooms) r.polygon = r.polygon.map(s);
  }
  for (const v of m.volumes) v.polygon = v.polygon.map(s);
  for (const t of m.site.trees) { t.x *= k; t.y *= k; }
  if (m.site.pool) { m.site.pool.x *= k; m.site.pool.y *= k; }
  for (const r of m.sources) { r.scale *= k; r.origin = s(r.origin); }
  m.assumptions = m.assumptions.filter((a) => !a.startsWith("Échelle"));
}

export function togglePool(m: BuildingModel) {
  if (m.site.pool) { m.site.pool = null; return; }
  const b = houseBounds(m), w = Math.max(5, Math.min(10, b.w * 0.55));
  m.site.pool = { x: b.x0 + (b.w - w) / 2, y: b.y1 + 4.2, w, d: 3.8 };
}
export function toggleTrees(m: BuildingModel) {
  if (m.site.trees.length) { m.site.trees = []; return; }
  const b = houseBounds(m), g = Math.max(5, b.w * 0.35);
  m.site.trees = [{ x: b.x0 - g, y: b.y0 + 1, h: 8.5, kind: "round" }, { x: b.x1 + g, y: b.y1 + 2, h: 7, kind: "birch" }, { x: b.x1 + g * 0.8, y: b.y0 - g * 0.8, h: 9.5, kind: "pine" }, { x: b.x0 - g * 1.2, y: b.y1 + g, h: 6, kind: "birch" }];
}
