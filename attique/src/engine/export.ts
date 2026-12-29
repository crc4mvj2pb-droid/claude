/** Exports géométriques, sans navigateur : GLB, OBJ + MTL, STL, DXF. */
import type { Part } from "./mesh";
import { material } from "./materials";
import { footprint, openRing, ringPoly, safeDiff, safeUnion, wallFrame, wallQuad } from "./geom2d";
import type { BuildingModel, Pt } from "./schema";

const linear = (hex: string) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

export function toGLB(parts: Part[]): Uint8Array<ArrayBuffer> {
  const chunks: Uint8Array[] = [], views: object[] = [], accessors: object[] = [];
  let offset = 0;
  const push = (data: Float32Array | Uint32Array, target: number, type: string, count: number, extra = {}) => {
    const u = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    chunks.push(u);
    views.push({ buffer: 0, byteOffset: offset, byteLength: u.byteLength, target });
    offset += u.byteLength;
    accessors.push({ bufferView: views.length - 1, componentType: data instanceof Float32Array ? 5126 : 5125, count, type, ...extra });
    return accessors.length - 1;
  };
  const mats = [...new Set(parts.map((p) => p.material))];
  const materials = mats.map((id) => {
    const m = material(id), g = m.texture === "glass" || m.texture === "water";
    return {
      name: id, doubleSided: m.texture === "leaf" || g, ...(g ? { alphaMode: "BLEND" } : {}),
      pbrMetallicRoughness: { baseColorFactor: [...linear(m.color), g ? (id === "glass" ? 0.25 : 0.8) : 1], roughnessFactor: m.rough, metallicFactor: m.metal ?? 0 },
    };
  });
  const meshes = parts.map((p) => {
    const n = p.positions.length / 3, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.positions.length; i++) { const k = i % 3; min[k] = Math.min(min[k], Math.fround(p.positions[i])); max[k] = Math.max(max[k], Math.fround(p.positions[i])); }
    return {
      name: p.key,
      primitives: [{
        attributes: {
          POSITION: push(new Float32Array(p.positions), 34962, "VEC3", n, { min, max }),
          NORMAL: push(new Float32Array(p.normals), 34962, "VEC3", n),
          TEXCOORD_0: push(new Float32Array(p.uvs), 34962, "VEC2", n),
        },
        indices: push(new Uint32Array(p.indices), 34963, "SCALAR", p.indices.length), material: mats.indexOf(p.material),
      }],
    };
  });
  const json = {
    asset: { version: "2.0", generator: "Attique" }, scene: 0, scenes: [{ nodes: meshes.map((_, i) => i) }],
    nodes: meshes.map((m, i) => ({ mesh: i, name: m.name })), meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: offset }],
  };
  let head = new TextEncoder().encode(JSON.stringify(json));
  if (head.length % 4) { const h = new Uint8Array(Math.ceil(head.length / 4) * 4).fill(32); h.set(head); head = h; }
  const total = 12 + 8 + head.length + 8 + offset, out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, head.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(head, 20);
  let o = 20 + head.length;
  dv.setUint32(o, offset, true); dv.setUint32(o + 4, 0x004e4942, true); o += 8;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

export function toOBJ(parts: Part[]) {
  const out = ["# Attique : unités en mètres, axe Y vers le haut"];
  let base = 1;
  const f = (n: number) => n.toFixed(4);
  for (const p of parts) {
    out.push(`o ${p.key.replaceAll("|", "_")}`, `usemtl ${p.material}`);
    const n = p.positions.length / 3;
    for (let i = 0; i < n; i++) out.push(`v ${f(p.positions[i * 3])} ${f(p.positions[i * 3 + 1])} ${f(p.positions[i * 3 + 2])}`);
    for (let i = 0; i < n; i++) out.push(`vt ${f(p.uvs[i * 2])} ${f(p.uvs[i * 2 + 1])}`);
    for (let i = 0; i < n; i++) out.push(`vn ${f(p.normals[i * 3])} ${f(p.normals[i * 3 + 1])} ${f(p.normals[i * 3 + 2])}`);
    for (let i = 0; i < p.indices.length; i += 3) out.push("f " + [0, 1, 2].map((k) => { const v = p.indices[i + k] + base; return `${v}/${v}/${v}`; }).join(" "));
    base += n;
  }
  return out.join("\n") + "\n";
}

export function toSTL(parts: Part[]): Uint8Array<ArrayBuffer> {
  const tris = parts.reduce((s, p) => s + p.indices.length / 3, 0);
  const out = new Uint8Array(84 + tris * 50), dv = new DataView(out.buffer);
  dv.setUint32(80, tris, true);
  let o = 84;
  // STL : axe Z vers le haut, en millimètres (usage impression 3D).
  const put = (x: number, y: number, z: number, s: number) => { dv.setFloat32(o, x * s, true); dv.setFloat32(o + 4, -z * s, true); dv.setFloat32(o + 8, y * s, true); o += 12; };
  for (const p of parts) for (let i = 0; i < p.indices.length; i += 3) {
    const a = p.indices[i] * 3;
    put(p.normals[a], p.normals[a + 1], p.normals[a + 2], 1);
    for (let k = 0; k < 3; k++) { const v = p.indices[i + k] * 3; put(p.positions[v], p.positions[v + 1], p.positions[v + 2], 1000); }
    o += 2;
  }
  return out;
}

/** DXF R12 minimal : un calque par nature et par niveau, unités en mètres. */
export function toDXF(model: BuildingModel) {
  const e: string[] = [];
  const line = (layer: string, a: Pt, b: Pt) => e.push("0", "LINE", "8", layer, "10", a[0].toFixed(4), "20", (-a[1]).toFixed(4), "30", "0", "11", b[0].toFixed(4), "21", (-b[1]).toFixed(4), "31", "0");
  const ring = (layer: string, r: Pt[]) => r.forEach((p, i) => line(layer, p, r[(i + 1) % r.length]));
  model.levels.forEach((level, i) => {
    const cuts = level.walls.flatMap((w) => w.openings.map((o) => {
      const { u, n } = wallFrame(w), h = w.thickness / 2 + 0.01;
      const q = (t: number, s: number): Pt => [w.a[0] + u[0] * t + n[0] * s, w.a[1] + u[1] * t + n[1] * s];
      const a = o.offset - o.width / 2, b = o.offset + o.width / 2;
      line(`N${i}_OUVERTURES`, q(a, 0), q(b, 0));
      return ringPoly([q(a, h), q(b, h), q(b, -h), q(a, -h)]);
    }));
    for (const poly of safeDiff(safeUnion(level.walls.map((w) => ringPoly(wallQuad(w, level.walls)))), cuts)) poly.forEach((r) => ring(`N${i}_MURS`, openRing(r)));
    for (const r of level.rooms) {
      ring(`N${i}_PIECES`, r.polygon);
      const c = r.polygon.reduce((s, p) => [s[0] + p[0] / r.polygon.length, s[1] + p[1] / r.polygon.length] as Pt, [0, 0] as Pt);
      e.push("0", "TEXT", "8", `N${i}_TEXTES`, "10", c[0].toFixed(3), "20", (-c[1]).toFixed(3), "30", "0", "40", "0.25", "1", r.name.normalize("NFD").replace(/[^\x20-\x7e]/g, ""));
    }
    for (const p of footprint(level.walls)) ring(`N${i}_EMPRISE`, openRing(p[0]));
  });
  return ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "6", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES", ...e, "0", "ENDSEC", "0", "EOF"].join("\n") + "\n";
}
