/** Textures PBR procédurales : couleur et relief dessinés dans un canvas, à l'échelle réelle (UV en mètres). */
import * as THREE from "three";
import { material as def, type Material } from "@/engine/materials";

const N = 512;
type Draw = (h: CanvasRenderingContext2D, c: CanvasRenderingContext2D, size: number, r: () => number) => void;
const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const shade = (v: number) => (v >= 1 ? `rgba(255,255,255,${Math.min(1, v - 1)})` : `rgba(0,0,0,${Math.min(1, 1 - v)})`);

/** Bruit fractal raccordable, écrit dans un tableau. */
function fbm(size: number, cells: number, octaves: number, r: () => number) {
  const out = new Float32Array(size * size);
  let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++, cells *= 2, amp *= 0.5) {
    const g = Float32Array.from({ length: cells * cells }, r);
    sum += amp;
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = (y0 % cells) * cells, b = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % cells;
        const p = g[a + x0] + (g[a + x1] - g[a + x0]) * sx, q = g[b + x0] + (g[b + x1] - g[b + x0]) * sx;
        out[y * size + x] += (p + (q - p) * sy) * amp;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
function grain(ctx: CanvasRenderingContext2D, f: Float32Array, k: number, sx = 1, sy = 1) {
  const d = ctx.getImageData(0, 0, N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = 1 + (f[((y * sy) % N) * N + ((x * sx) % N)] - 0.5) * 2 * k, i = (y * N + x) * 4;
    d.data[i] *= v; d.data[i + 1] *= v; d.data[i + 2] *= v;
  }
  ctx.putImageData(d, 0, 0);
}
/** Couleur de la matière en cours de dessin : chaque élément repart d'elle, les joints restent sombres. */
let tint = "#fff";
const cellRect = (h: CanvasRenderingContext2D, c: CanvasRenderingContext2D, x: number, y: number, w: number, k: number, gap: number, tone: number, level = 0.85) => {
  // Dessin raccordé en x : le motif se répète sans couture.
  for (const ox of [0, -N, N]) {
    for (const f of [tint, shade(tone)]) { c.fillStyle = f; c.fillRect(x + ox + gap / 2, y + gap / 2, w - gap, k - gap); }
    h.fillStyle = `rgb(${level * 255},${level * 255},${level * 255})`; h.fillRect(x + ox + gap / 2, y + gap / 2, w - gap, k - gap);
  }
};
const base = (h: CanvasRenderingContext2D, c: CanvasRenderingContext2D, dark: number) => { h.fillStyle = "#222"; h.fillRect(0, 0, N, N); c.fillStyle = `rgba(0,0,0,${dark})`; c.fillRect(0, 0, N, N); };

const DRAW: Partial<Record<Material["texture"], Draw>> = {
  plaster: (h, c, _s, r) => { h.fillStyle = "#808080"; h.fillRect(0, 0, N, N); grain(h, fbm(N, 64, 3, r), 0.5); grain(c, fbm(N, 3, 4, r), 0.07); },
  concrete: (h, c, _s, r) => {
    base(h, c, 0.35);
    for (let j = 0; j < 2; j++) cellRect(h, c, 0, (j * N) / 2, N, N / 2, 2, 1 + (r() - 0.5) * 0.08);
    const px = N / 2.7;
    for (const y of [0.25, 0.75]) for (const x of [0.2, 0.8]) for (const [ctx, col] of [[h, "#333"], [c, "rgba(0,0,0,.45)"]] as const) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x * N, y * N, 0.018 * px, 0, 7); ctx.fill(); }
    grain(c, fbm(N, 4, 6, r), 0.2); grain(h, fbm(N, 32, 3, r), 0.08);
  },
  planks: (h, c, s, r) => {
    base(h, c, 0.75);
    const n = Math.round(s / 0.13);
    for (let i = 0; i < n; i++) cellRect(h, c, (i * N) / n, -4, N / n, N + 8, 2.5, 0.84 + r() * 0.24);
    const f = fbm(N, 8, 4, r), d = c.getImageData(0, 0, N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = 1 + (f[((y >> 4) * N + ((x * 5) % N)) % f.length] - 0.5) * 0.5, i = (y * N + x) * 4; for (let k = 0; k < 3; k++) d.data[i + k] *= v; }
    c.putImageData(d, 0, 0);
  },
  parquet: (h, c, s, r) => {
    base(h, c, 0.6);
    const n = Math.round(s / 0.15);
    for (let j = 0; j < n; j++) { const o = r() * N, L = N * 0.8; for (let x = 0; x < 2; x++) cellRect(h, c, ((o + x * L) % N), (j * N) / n, x ? N - L : L, N / n, 1.2, 0.86 + r() * 0.26); }
    const f = fbm(N, 8, 4, r), d = c.getImageData(0, 0, N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = 1 + (f[(((y * 5) % N) * N + (x >> 4)) % f.length] - 0.5) * 0.35, i = (y * N + x) * 4; for (let k = 0; k < 3; k++) d.data[i + k] *= v; }
    c.putImageData(d, 0, 0);
  },
  brick: (h, c, s, r) => {
    h.fillStyle = "#333"; h.fillRect(0, 0, N, N); c.fillStyle = "rgba(190,184,174,.75)"; c.fillRect(0, 0, N, N);
    const rows = Math.round(s / 0.0657), cols = Math.round(s / 0.23);
    c.globalCompositeOperation = "source-over";
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) cellRect(h, c, ((i + (j % 2) / 2) * N) / cols, (j * N) / rows, N / cols, N / rows, 5, 0, 0.8);
    c.fillStyle = "#fff";
  },
  tile: (h, c, s, r) => { base(h, c, 0.35); const n = Math.max(1, Math.round(s / 0.8)); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cellRect(h, c, (i * N) / n, (j * N) / n, N / n, N / n, 2, 0.98 + r() * 0.04); grain(c, fbm(N, 6, 5, r), 0.06); },
  slate: (h, c, s, r) => {
    base(h, c, 0.7);
    const rows = Math.round(s / 0.16), cols = Math.round(s / 0.23);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = ((i + (j % 2) / 2) * N) / cols, y = (j * N) / rows;
      cellRect(h, c, x, y, N / cols, N / rows, 2.5, 0.8 + r() * 0.34);
      for (const ox of [0, -N]) { const g = h.createLinearGradient(0, y, 0, y + N / rows); g.addColorStop(0, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(0,0,0,.5)"); h.fillStyle = g; h.fillRect(x + ox + 1, y + 1, N / cols - 2, N / rows - 2); }
    }
    grain(c, fbm(N, 16, 4, r), 0.12);
  },
  tiles: (h, c, s, r) => {
    base(h, c, 0.2);
    const cols = Math.round(s / 0.2), rows = Math.round(s / 0.32), w = N / cols, k = N / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = i * w, y = j * k;
      for (const f of [tint, shade(0.82 + r() * 0.34)]) { c.fillStyle = f; c.fillRect(x, y, w, k); }
      const g = h.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, "#111"); g.addColorStop(0.5, "#fff"); g.addColorStop(1, "#111"); h.fillStyle = g; h.fillRect(x, y, w, k);
      const q = c.createLinearGradient(x, 0, x + w, 0); q.addColorStop(0, "rgba(0,0,0,.55)"); q.addColorStop(0.35, "rgba(0,0,0,0)"); q.addColorStop(0.65, "rgba(0,0,0,0)"); q.addColorStop(1, "rgba(0,0,0,.55)"); c.fillStyle = q; c.fillRect(x, y, w, k);
      for (const ctx of [h, c]) { ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(x, y, w, 3); }
    }
  },
  stone: (h, c, s, r) => {
    h.fillStyle = "#444"; h.fillRect(0, 0, N, N); c.fillStyle = "rgba(60,50,40,.35)"; c.fillRect(0, 0, N, N);
    let y = 0;
    while (y < N - 2) {
      let k = Math.min(N - y, (0.13 + r() * 0.13) * (N / s)); if (N - y - k < 22) k = N - y;
      let x = 0; const o = r() * N;
      while (x < N - 2) {
        let w = Math.min(N - x, (0.2 + r() * 0.32) * (N / s)); if (N - x - w < 26) w = N - x;
        const tone = 0.8 + r() * 0.32, lv = 0.65 + r() * 0.35;
        for (const ox of [0, -N]) for (const [ctx, f] of [[c, tint], [c, shade(tone)], [h, `rgb(${lv * 255},${lv * 255},${lv * 255})`]] as const) { ctx.fillStyle = f; ctx.beginPath(); ctx.roundRect(((x + o) % N) + ox + 1.5, y + 1.5, w - 3, k - 3, 6); ctx.fill(); }
        x += w;
      }
      y += k;
    }
    grain(c, fbm(N, 24, 5, r), 0.28); grain(h, fbm(N, 24, 5, r), 0.45);
  },
  gravel: (h, c, _s, r) => {
    base(h, c, 0.5);
    for (let i = 0; i < 5200; i++) { const x = r() * N, y = r() * N, q = 2 + r() * 4, t = 0.72 + r() * 0.42; for (const ox of [0, x < 8 ? N : -N]) { for (const f of [tint, shade(t)]) { c.fillStyle = f; c.beginPath(); c.arc(x + ox, y, q, 0, 7); c.fill(); } h.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.5})`; h.beginPath(); h.arc(x + ox, y, q * 0.8, 0, 7); h.fill(); } }
  },
  grass: (h, c, _s, r) => {
    h.fillStyle = "#777"; h.fillRect(0, 0, N, N);
    grain(c, fbm(N, 4, 6, r), 0.35);
    for (let i = 0; i < 15000; i++) { const x = r() * N, y = r() * N, a = r() * 6.28, l = 4 + r() * 7, t = r(); for (const ctx of [c, h]) { ctx.strokeStyle = ctx === c ? (t > 0.5 ? `rgba(190,205,110,${0.1 + r() * 0.22})` : `rgba(15,30,8,${0.12 + r() * 0.3})`) : `rgba(255,255,255,${t * 0.4})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); } }
  },
  metal: (h, c, s, r) => { h.fillStyle = "#777"; h.fillRect(0, 0, N, N); const n = Math.round(s / 0.5); for (let i = 0; i < n; i++) { h.fillStyle = "#fff"; h.fillRect((i * N) / n, 0, 5, N); c.fillStyle = "rgba(0,0,0,.4)"; c.fillRect((i * N) / n + 5, 0, 2, N); } grain(c, fbm(N, 5, 5, r), 0.07); },
  fabric: (h, c, _s, r) => { h.fillStyle = "#777"; h.fillRect(0, 0, N, N); for (let i = 0; i < N; i += 4) { h.fillStyle = "rgba(0,0,0,.35)"; h.fillRect(i, 0, 1.5, N); h.fillRect(0, i, N, 1.5); } grain(c, fbm(N, 40, 3, r), 0.12); },
};

const RELIEF: Partial<Record<Material["texture"], number>> = { plaster: 0.5, concrete: 0.8, planks: 1.6, parquet: 0.6, brick: 2.2, tile: 0.6, slate: 2, tiles: 3.2, stone: 2.6, gravel: 2, grass: 1.6, metal: 1.6, fabric: 0.7 };

function normalFrom(h: CanvasRenderingContext2D, k: number) {
  const s = h.getImageData(0, 0, N, N).data, out = h.createImageData(N, N), at = (x: number, y: number) => s[(((y + N) % N) * N + ((x + N) % N)) * 4] / 255;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y + 1) - at(x, y - 1)) * k, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    out.data[i] = (dx / l) * 127 + 128; out.data[i + 1] = (dy / l) * 127 + 128; out.data[i + 2] = (1 / l) * 127 + 128; out.data[i + 3] = 255;
  }
  h.putImageData(out, 0, 0);
}

type Maps = { map: THREE.Texture; normalMap: THREE.Texture };
const maps = new Map<string, Maps | null>();
function mapsFor(m: Material): Maps | null {
  if (maps.has(m.id)) return maps.get(m.id)!;
  const draw = DRAW[m.texture];
  if (!draw || typeof document === "undefined") { maps.set(m.id, null); return null; }
  const mk = () => { const e = document.createElement("canvas"); e.width = e.height = N; return e.getContext("2d", { willReadFrequently: true })!; };
  const h = mk(), c = mk(), seed = [...m.id].reduce((s, q) => (s * 31 + q.charCodeAt(0)) % 99991, 7) + 1, r = rng(seed);
  c.fillStyle = tint = m.color; c.fillRect(0, 0, N, N);
  if (m.texture === "brick") {
    // La brique porte la couleur, le joint reste minéral.
    const s = m.size ?? 1, rows = Math.round(s / 0.0657), cols = Math.round(s / 0.23);
    h.fillStyle = "#333"; h.fillRect(0, 0, N, N); c.fillStyle = "#a9a296"; c.fillRect(0, 0, N, N);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = ((i + (j % 2) / 2) * N) / cols, y = (j * N) / rows, w = N / cols, k = N / rows, t = 0.75 + r() * 0.45;
      for (const ox of [0, -N]) { c.fillStyle = m.color; c.fillRect(x + ox + 2, y + 2, w - 4, k - 4); c.fillStyle = shade(t); c.fillRect(x + ox + 2, y + 2, w - 4, k - 4); h.fillStyle = "#ccc"; h.fillRect(x + ox + 2, y + 2, w - 4, k - 4); }
    }
    grain(c, fbm(N, 32, 4, r), 0.2); grain(h, fbm(N, 48, 3, r), 0.25);
  } else draw(h, c, m.size ?? 1, r);
  normalFrom(h, RELIEF[m.texture] ?? 1);
  const tex = (ctx: CanvasRenderingContext2D, srgb: boolean) => {
    const q = new THREE.CanvasTexture(ctx.canvas);
    q.wrapS = q.wrapT = THREE.RepeatWrapping; q.repeat.setScalar(1 / (m.size ?? 1)); q.anisotropy = 8;
    if (srgb) q.colorSpace = THREE.SRGBColorSpace;
    return q;
  };
  const out = { map: tex(c, true), normalMap: tex(h, false) };
  maps.set(m.id, out);
  return out;
}

const cache = new Map<string, THREE.Material>();
/** Matière three.js partagée. Les matières éclairées de l'intérieur sont ajustées par `setNight`. */
export function threeMaterial(id: string): THREE.Material {
  const hit = cache.get(id);
  if (hit) return hit;
  const m = def(id);
  let out: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial;
  if (m.texture === "glass") out = new THREE.MeshPhysicalMaterial({ color: "#dfeaee", roughness: 0.02, metalness: 0, transparent: true, opacity: 0.22, envMapIntensity: 2.2, side: THREE.DoubleSide, depthWrite: false });
  else if (m.texture === "water") out = new THREE.MeshPhysicalMaterial({ color: "#3b8ea3", roughness: 0.05, transparent: true, opacity: 0.72, envMapIntensity: 1.6 });
  else {
    const t = mapsFor(m);
    out = new THREE.MeshStandardMaterial({ color: t ? "#ffffff" : m.color, roughness: m.rough, metalness: m.metal ?? 0, ...(t ?? {}), side: m.texture === "leaf" ? THREE.DoubleSide : THREE.FrontSide });
    if (t) out.normalScale.setScalar(m.texture === "grass" ? 0.6 : 1);
  }
  out.name = id;
  cache.set(id, out);
  return out;
}

const LIT = ["ceiling", "plaster-white", "floor-oak", "floor-walnut", "floor-tile"];
/** Variante chaude des matières intérieures quand la nuit tombe : les fenêtres s'éclairent. */
const lit = new Map<string, THREE.MeshStandardMaterial>();
export function litMaterial(id: string): THREE.MeshStandardMaterial {
  let m = lit.get(id);
  if (!m) { m = (threeMaterial(id) as THREE.MeshStandardMaterial).clone(); m.emissive = new THREE.Color("#ffb066"); if (m.map) m.emissiveMap = m.map; m.emissiveIntensity = 0; lit.set(id, m); }
  return m;
}
export function setNight(k: number) { for (const [id, m] of lit) m.emissiveIntensity = k * (id === "ceiling" ? 1.6 : LIT.includes(id) ? 0.85 : 0.6); }
/** Aperçu d'une matière pour les nuanciers : un détail de sa vraie texture. */
export function swatchUrl(id: string): string | null {
  const t = mapsFor(def(id)); if (!t) return null;
  const c = document.createElement("canvas"); c.width = c.height = 96;
  c.getContext("2d")!.drawImage(t.map.image as HTMLCanvasElement, 0, 0, N * 0.55, N * 0.55, 0, 0, 96, 96);
  return c.toDataURL("image/jpeg", 0.8);
}
