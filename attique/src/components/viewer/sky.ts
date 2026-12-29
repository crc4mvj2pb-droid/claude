/** Ciel analytique : une carte équirectangulaire sert au fond, aux reflets et au lancer de rayons. */
import * as THREE from "three";

export type Light = { sun: THREE.Vector3; sunColor: THREE.Color; sunIntensity: number; env: number; night: number; fog: THREE.Color; exposure: number };
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const KEYS: { e: number; zenith: number[]; horizon: number[]; sun: number[]; i: number; env: number }[] = [
  { e: -10, zenith: [0.012, 0.025, 0.075], horizon: [0.04, 0.07, 0.16], sun: [0.4, 0.5, 0.9], i: 0.12, env: 0.9 },
  { e: -3, zenith: [0.035, 0.075, 0.2], horizon: [0.24, 0.24, 0.36], sun: [0.6, 0.6, 0.9], i: 0.2, env: 1 },
  { e: 3, zenith: [0.1, 0.19, 0.4], horizon: [0.95, 0.56, 0.36], sun: [1, 0.5, 0.24], i: 1.7, env: 0.95 },
  { e: 14, zenith: [0.14, 0.3, 0.62], horizon: [0.85, 0.78, 0.7], sun: [1, 0.78, 0.54], i: 3.4, env: 0.85 },
  { e: 45, zenith: [0.13, 0.32, 0.74], horizon: [0.66, 0.79, 0.93], sun: [1, 0.95, 0.88], i: 4.2, env: 0.8 },
];

/** `north` : rotation du bâtiment par rapport au nord, en degrés. */
export function lightAt(hour: number, north = 0): Light & { zenith: number[]; horizon: number[] } {
  const t = (hour - 13.5) / 7.5;
  const e = 58 * Math.cos((t * Math.PI) / 2) - (Math.abs(t) > 1 ? (Math.abs(t) - 1) * 40 : 0);
  let i = 0;
  while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = Math.min(1, Math.max(0, (e - a.e) / (b.e - a.e)));
  // Le sud du plan est en bas (y positif). Le soleil passe d'est en ouest par le sud.
  const az = ((t * 100 + north) * Math.PI) / 180, el = (Math.max(e, 2.5) * Math.PI) / 180;
  const horizon = mix(a.horizon, b.horizon, k), night = 1 - smooth(e, -2, 9);
  return {
    sun: new THREE.Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)),
    sunColor: new THREE.Color(...(mix(a.sun, b.sun, k) as [number, number, number])), sunIntensity: a.i + (b.i - a.i) * k, env: a.env + (b.env - a.env) * k,
    zenith: mix(a.zenith, b.zenith, k), horizon, night, fog: new THREE.Color(...(horizon as [number, number, number])), exposure: 0.95 + night * 0.85,
  };
}

let noise: Float32Array | null = null;
function cloud(u: number, v: number) {
  if (!noise) { let s = 11; noise = Float32Array.from({ length: 4096 }, () => ((s = (s * 16807) % 2147483647) / 2147483647)); }
  let a = 0.5, sum = 0;
  for (let o = 0; o < 5; o++, u *= 2.1, v *= 2.1, a *= 0.5) {
    const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), g = (i: number, j: number) => noise![((((x + i) & 63) + ((y + j) & 63) * 64))];
    sum += a * ((g(0, 0) * (1 - sx) + g(1, 0) * sx) * (1 - sy) + (g(0, 1) * (1 - sx) + g(1, 1) * sx) * sy);
  }
  return sum;
}

export function skyTexture(l: ReturnType<typeof lightAt>, W = 1024): THREE.DataTexture {
  const H = W / 2, data = new Float32Array(W * H * 4), d = new THREE.Vector3(), dusk = l.night;
  for (let y = 0; y < H; y++) {
    const phi = ((y + 0.5) / H - 0.5) * Math.PI, up = Math.sin(phi), c = Math.cos(phi);
    for (let x = 0; x < W; x++) {
      const th = ((x + 0.5) / W - 0.5) * 2 * Math.PI, i = (y * W + x) * 4;
      d.set(Math.cos(th) * c, up, Math.sin(th) * c);
      const s = Math.max(0, d.dot(l.sun)), g = Math.pow(1 - Math.max(0, up), 3.2);
      let col = mix(l.zenith, l.horizon, g);
      const glow = Math.pow(s, 6) * 0.35 + Math.pow(s, 90) * 1.4;
      col = [col[0] + l.sunColor.r * glow * (1 - dusk * 0.8), col[1] + l.sunColor.g * glow * (1 - dusk * 0.8), col[2] + l.sunColor.b * glow * (1 - dusk * 0.8)];
      if (up > 0.02) {
        const q = smooth(cloud(d.x / (up + 0.12) * 0.9 + 9, d.z / (up + 0.12) * 1.9 + 5), 0.46, 0.78) * smooth(up, 0.02, 0.2) * 0.55, w = mix([1.1, 1.1, 1.12], [l.horizon[0] * 0.55, l.horizon[1] * 0.55, l.horizon[2] * 0.6], dusk);
        col = mix(col, w, q);
      } else if (up < 0) col = mix(l.horizon, [l.horizon[0] * 0.26, l.horizon[1] * 0.3, l.horizon[2] * 0.2], smooth(-up, 0.12, 0.45));
      data[i] = col[0]; data[i + 1] = col[1]; data[i + 2] = col[2]; data[i + 3] = 1;
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
