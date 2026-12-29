import { describe, expect, it } from "vitest";
import { buildMeshes } from "@/engine/build";
import { toDXF, toGLB, toOBJ, toSTL } from "@/engine/export";
import { BuildingModel } from "@/engine/schema";
import { SAMPLES } from "@/engine/samples";
import { isMaterial } from "@/engine/materials";
import { footprint, area, openRing } from "@/engine/geom2d";

describe.each(SAMPLES)("moteur : $slug", ({ model }) => {
  const parts = buildMeshes(model);
  it("respecte le schéma", () => { expect(BuildingModel.safeParse(model).error).toBeUndefined(); });
  it("produit une géométrie finie, indexée et matérialisée", () => {
    expect(parts.length).toBeGreaterThan(8);
    for (const p of parts) {
      const n = p.positions.length / 3;
      expect(p.positions.every(Number.isFinite)).toBe(true);
      expect(p.normals.length).toBe(n * 3); expect(p.uvs.length).toBe(n * 2);
      let max = 0; for (const i of p.indices) max = Math.max(max, i);
      expect(max).toBeLessThan(n);
      expect(isMaterial(p.material), p.material).toBe(true);
    }
  });
  it("oriente les triangles comme leurs normales", () => {
    let bad = 0, total = 0;
    for (const p of parts) if (p.layer !== "trees") for (let i = 0; i < p.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => p.positions.slice(p.indices[i + k] * 3, p.indices[i + k] * 3 + 3));
      const e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]);
      const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      if (Math.hypot(...n) < 1e-7) continue;
      total++;
      const m = p.indices[i] * 3;
      if (n[0] * p.normals[m] + n[1] * p.normals[m + 1] + n[2] * p.normals[m + 2] < 0) bad++;
    }
    expect(bad / total).toBeLessThan(0.001);
  });
  it("exporte GLB, OBJ, STL et DXF", () => {
    const glb = toGLB(parts), dv = new DataView(glb.buffer);
    expect(dv.getUint32(0, true)).toBe(0x46546c67); expect(dv.getUint32(8, true)).toBe(glb.length);
    expect(toOBJ(parts)).toContain("usemtl");
    const stl = toSTL(parts); expect(stl.length).toBe(84 + 50 * new DataView(stl.buffer).getUint32(80, true));
    expect(toDXF(model)).toMatch(/N0_MURS[\s\S]*EOF\n$/);
  });
});

it("calcule l'emprise d'un plan en L", () => {
  const patio = SAMPLES.find((s) => s.slug === "patio")!.model;
  const fp = footprint(patio.levels[0].walls);
  expect(fp).toHaveLength(1);
  expect(area(openRing(fp[0][0]))).toBeCloseTo(15.3 * 5.8 + 6.3 * 7.5, 0);
});
