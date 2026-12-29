import { describe, expect, it } from "vitest";
import { buildMeshes } from "../src/engine/build";
import * as E from "../src/engine/edit";
import { area, wallFrame, wallLength } from "../src/engine/geom2d";
import { SAMPLES, sample } from "../src/engine/samples";
import { BuildingModel } from "../src/engine/schema";

const draft = (s = "longere") => structuredClone(sample(s)!.model);
const valid = (m: BuildingModel) => { BuildingModel.parse(m); for (const p of buildMeshes(m)) expect(p.positions.every(Number.isFinite)).toBe(true); };

describe("édition", () => {
  it("ajoute une fenêtre dans le plus grand vide, sans chevauchement", () => {
    for (const s of SAMPLES) {
      const m = structuredClone(s.model), l = m.levels[0];
      for (const w of l.walls) { E.addOpening(l, w.id, "window"); const o = [...w.openings].sort((a, b) => a.offset - b.offset); o.forEach((q, i) => { expect(q.offset + q.width / 2).toBeLessThanOrEqual(wallLength(w) + 1e-6); if (i) expect(q.offset - q.width / 2).toBeGreaterThanOrEqual(o[i - 1].offset + o[i - 1].width / 2 - 1e-6); }); }
      valid(m);
    }
  });
  it("borne une ouverture démesurée à son mur et à son étage", () => {
    const m = draft(), l = m.levels[0], w = l.walls.find((q) => q.openings.length)!, o = w.openings[0];
    E.setOpening(l, w.id, o.id, { width: 99, height: 99, sill: 1 });
    expect(o.sill + o.height).toBeLessThanOrEqual(l.height); expect(o.width).toBeLessThan(wallLength(w)); valid(m);
  });
  it("déplace un mur : les murs raccordés et la pièce suivent", () => {
    const m = draft("grange"), l = m.levels[0];
    let moved = 0;
    for (const w of l.walls.map((q) => q.id)) {
      const before = structuredClone(l), a0 = l.rooms.reduce((s, r) => s + area(r.polygon), 0);
      if (!E.moveWall(l, w, 0.3)) { expect(l).toEqual(before); continue; }
      moved++;
      for (const q of l.walls) { const f = wallFrame(q), was = wallFrame(before.walls.find((x) => x.id === q.id)!); expect(f.u[0] * was.u[0] + f.u[1] * was.u[1]).toBeGreaterThan(0.99); for (const o of q.openings) { const b = before.walls.find((x) => x.id === q.id)!, ob = b.openings.find((x) => x.id === o.id)!; if (q.id !== w) { expect(q.a[0] + f.u[0] * o.offset).toBeCloseTo(b.a[0] + was.u[0] * ob.offset, 5); expect(q.a[1] + f.u[1] * o.offset).toBeCloseTo(b.a[1] + was.u[1] * ob.offset, 5); } } }
      expect(Math.abs(l.rooms.reduce((s, r) => s + area(r.polygon), 0) - a0)).toBeLessThan(12);
      valid(m);
    }
    expect(moved).toBeGreaterThan(2);
  });
  it("ajoute puis retire un étage", () => { const m = draft("patio"), n = m.levels.length; E.addLevel(m); expect(m.levels).toHaveLength(n + 1); valid(m); E.removeTopLevel(m); expect(m.levels).toHaveLength(n); valid(m); });
  it("corrige l'échelle sans toucher aux hauteurs", () => { const m = draft(), h = m.levels[0].height; E.rescale(m, 20); expect(E.houseBounds(m).w).toBeCloseTo(20, 5); expect(m.levels[0].height).toBe(h); valid(m); });
  it("bassin et arbres", () => { const m = draft(); E.togglePool(m); E.toggleTrees(m); valid(m); E.togglePool(m); E.toggleTrees(m); valid(m); });
});
