/** Scène 3D de l'accueil : un cadenas entouré des touches qui composent le mot de passe affiché. Chargée à part, après le texte. */
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CAPS, CAPS_TIGHT, type World } from './worlds';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const FRONT = 0.56, HOLE_Y = -0.1;

/** Contour du trou de serrure, dans le repère du cadenas. `k` l'élargit pour la plaque. */
function keyhole(s: T.Path, k = 0) {
  const r = 0.21 + k, a = 0.42;
  s.moveTo(0.18 + k, HOLE_Y - 0.36 - k);
  s.lineTo(Math.sin(a) * r, HOLE_Y + 0.14 - Math.cos(a) * r);
  s.absarc(0, HOLE_Y + 0.14, r, a - Math.PI / 2, 1.5 * Math.PI - a, false);
  s.lineTo(-0.18 - k, HOLE_Y - 0.36 - k);
  s.closePath();
}
function rounded(w: number, h: number, r: number) {
  const s = new T.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

function glyph(char: string) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#10131c'; g.font = '600 168px Geist, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(char, 128, 138);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export interface Hole { path: string }
export interface Scene { renew(password: string, world: World): void; dive(t: number): void; dispose(): void }

export function createScene(canvas: HTMLCanvasElement, password: string, world: World, still: boolean, free: () => DOMRect, onHole: (h: Hole | null) => void): Scene {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = T.NeutralToneMapping; renderer.toneMappingExposure = 1;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 1, 0.04, 60);
  const pm = new T.PMREMGenerator(renderer), env = pm.fromScene(new RoomEnvironment(), 0.03);
  scene.environment = env.texture; scene.environmentIntensity = 0.7; pm.dispose();
  const key = new T.DirectionalLight('#fff', 2.2); key.position.set(-4, 6, 7); scene.add(key);

  // Cadenas
  const paint = new T.MeshPhysicalMaterial({ color: world.body, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 });
  const chrome = new T.MeshStandardMaterial({ color: '#eef1f6', metalness: 1, roughness: 0.17 });
  const lock = new T.Group(), shackle = new T.Group();
  const shape = rounded(2.1, 1.7, 0.36), hole = new T.Path(); keyhole(hole, 0.16); shape.holes.push(hole);
  const body = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 0.66, bevelSize: 0.14, bevelThickness: 0.16, bevelSegments: 8, curveSegments: 28 }), paint);
  body.position.z = -0.33;
  const plate = new T.Shape(), inner = new T.Path(); keyhole(plate, 0.17); keyhole(inner, 0.03); plate.holes.push(inner);
  const ring = new T.Mesh(new T.ExtrudeGeometry(plate, { depth: 0.05, bevelSize: 0.025, bevelThickness: 0.03, bevelSegments: 4, curveSegments: 40 }), chrome);
  ring.position.z = 0.48;
  const dark = new T.Mesh(new T.PlaneGeometry(1.1, 1.2), new T.MeshBasicMaterial({ color: '#04060c' })); dark.position.set(0, HOLE_Y, 0.3);
  const collars = [-0.68, 0.68].map(x => { const c = new T.Mesh(new T.TorusGeometry(0.235, 0.06, 16, 48), chrome); c.position.set(x, 0.99, 0); c.rotation.x = Math.PI / 2; return c; });
  const bow = Array.from({ length: 33 }, (_, i) => { const a = Math.PI * (1 - i / 32); return new T.Vector3(Math.cos(a) * 0.68, 0.75 + Math.sin(a) * 0.68, 0); });
  const path = new T.CatmullRomCurve3([new T.Vector3(-0.68, 0, 0), new T.Vector3(-0.68, 0.4, 0), ...bow, new T.Vector3(0.68, 0.4, 0), new T.Vector3(0.68, 0, 0)]);
  shackle.add(new T.Mesh(new T.TubeGeometry(path, 90, 0.19, 24), chrome)); shackle.position.y = 0.72;
  lock.add(body, ring, dark, ...collars, shackle); scene.add(lock);

  // Touches
  const capShape = new T.ExtrudeGeometry(rounded(0.6, 0.6, 0.12), { depth: 0.17, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 5 });
  const pos = capShape.attributes['position']!;
  for (let i = 0; i < pos.count; i++) { const k = 1 - 0.26 * clamp(pos.getZ(i) / 0.24); pos.setXY(i, pos.getX(i) * k, pos.getY(i) * k); }
  capShape.computeVertexNormals();
  const ivory = new T.MeshPhysicalMaterial({ color: '#f7efe0', roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const faceGeo = new T.PlaneGeometry(0.44, 0.44);
  const caps = CAPS.map((_, i) => {
    const g = new T.Group(), face = new T.Mesh(faceGeo, new T.MeshBasicMaterial({ map: glyph(password[i]!), transparent: true, toneMapped: false }));
    face.position.z = 0.244; g.add(new T.Mesh(capShape, ivory), face); scene.add(g);
    return { g, face, tilt: new T.Euler(Math.sin(i * 2.1) * 0.34, Math.cos(i * 1.7) * 0.4, Math.sin(i * 3.3) * 0.4) };
  });

  // État
  const area = { x: 0, y: 0, w: 1, h: 1, tight: false };
  let w = 1, h = 1, far = 12, dive = 0, spin = 0, turn = 0, px = 0, py = 0, mx = 0, my = 0, visible = true, id = 0;
  let change: { t0: number; password: string; to: T.Color; from: T.Color; swapped: boolean } | null = null;
  const setGlyphs = (p: string) => caps.forEach((k, i) => { k.face.material.map?.dispose(); k.face.material.map = glyph(p[i]!); });

  const draw = (now: number) => {
    const s = still ? 0 : now / 1000;
    mx += (px - mx) * 0.06; my += (py - my) * 0.06; if (!dragging) spin *= 0.94; turn += spin;
    let burst = 0, whirl = 0, lift = 0;
    if (change) {
      const t = clamp((now - change.t0) / 1500);
      whirl = smooth(t) * Math.PI * 2; lift = Math.sin(clamp(t * 1.15) * Math.PI) * 0.42;
      burst = t < 0.42 ? smooth(t / 0.42) : 1 - smooth(clamp((t - 0.48) / 0.5));
      paint.color.lerpColors(change.from, change.to, smooth(clamp((t - 0.3) / 0.3)));
      if (t > 0.44 && !change.swapped) { change.swapped = true; setGlyphs(change.password); }
      if (t === 1) change = null;
    }
    const calm = 1 - smooth(clamp(dive / 0.3)), rest = dive > 0.001 ? calm : 1;
    if (dive > 0.3) turn = 0;
    const lockY = -0.62;
    lock.rotation.set((0.1 + my * 0.22 + Math.sin(s * 0.8) * 0.03) * rest, (-0.42 + mx * 0.5 + turn + Math.sin(s * 0.6) * 0.07) * rest + whirl, (0.12 + Math.sin(s * 0.7) * 0.025) * rest);
    lock.position.y = lockY + Math.sin(s * 0.9) * 0.05 * rest;
    shackle.position.y = 0.72 + lift;
    // Le recul diminue de façon géométrique : l'approche paraît régulière.
    const near = 0.22, d = (far - FRONT) * (near / (far - FRONT)) ** dive;
    const go = smooth(clamp(dive / 0.45));
    camera.setViewOffset(w, h, (w / 2 - area.x) * (1 - go), (h / 2 - area.y) * (1 - go), w, h);
    camera.position.set(mx * 0.25 * rest, (lockY + HOLE_Y + 0.1) * go, FRONT + d); camera.updateMatrixWorld();
    const halfH = Math.tan(Math.PI / 12);
    for (const [i, k] of caps.entries()) {
      const [u, v, z, size] = (area.tight ? CAPS_TIGHT : CAPS)[i]!, H = halfH * (far - z) * area.h / h, W = halfH * (far - z) * area.w / h, open = 1 + burst * 0.9 + dive * 3;
      k.g.position.set(u * W * open - mx * z * 0.12, v * H * open + Math.sin(s * 0.9 + i * 1.3) * 0.07, z + burst * 1.5);
      k.g.rotation.set(k.tilt.x + Math.sin(s * 0.5 + i) * 0.14 + burst * 2.4, k.tilt.y + Math.cos(s * 0.45 + i) * 0.16 + mx * 0.25, k.tilt.z + burst * 1.6);
      k.g.scale.setScalar(size * Math.max(0.001, 1 - burst));
    }
    renderer.render(scene, camera);
    if (dive > 0.3) {
      const o = lock.localToWorld(new T.Vector3(0, HOLE_Y, FRONT)).project(camera), one = lock.localToWorld(new T.Vector3(0, HOLE_Y + 0.1, FRONT)).project(camera);
      const k = Math.abs(one.y - o.y) / 0.1 * h / 2, cx = (o.x + 1) * w / 2, cy = (1 - o.y) * h / 2, r = 0.24 * k, a = 0.42;
      const at = (x: number, y: number) => `${(cx + x).toFixed(1)} ${(cy - y).toFixed(1)}`;
      const top = 0.14 * k, nx = Math.sin(a) * r, ny = top - Math.cos(a) * r;
      onHole({ path: `path("M${at(0.21 * k, -0.39 * k)}L${at(nx, ny)}A${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${at(-nx, ny)}L${at(-0.21 * k, -0.39 * k)}Z")` });
    } else onHole(null);
  };
  // Un appareil lent dessine moins de points plutôt que de saccader. Mesure sur 40 images, sans compter les pauses.
  let sharp = 1, frames = 0, spent = 0, before = 0;
  const pace = (now: number) => {
    const d = now - before; before = now;
    if (d > 250) { frames = spent = 0; return; }
    spent += d;
    if (++frames < 40) return;
    if (spent / frames > 24 && sharp > 0.45) { sharp *= 0.75; fit(); }
    frames = spent = 0;
  };
  const loop = (now: number) => { id = 0; if (!still) pace(now); draw(now); if (visible && !still) id = requestAnimationFrame(loop); };
  const wake = () => { id ||= requestAnimationFrame(loop); };

  const fit = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, w < 700 ? 1.75 : 2) * sharp); renderer.setSize(w, h, false); };
  const resize = new ResizeObserver(() => {
    w = canvas.clientWidth || 1; h = canvas.clientHeight || 1; camera.aspect = w / h; camera.updateProjectionMatrix();
    const r = free(), top = canvas.getBoundingClientRect(); // la place que le texte laisse au cadenas
    Object.assign(area, { x: r.left - top.left + r.width / 2, y: r.top - top.top + r.height / 2, w: r.width, h: r.height, tight: r.width < 900 });
    const unit = Math.min(r.height * 0.86 / 3.35, r.width * 0.46 / 2.4); // pixels par unité
    far = h / unit / (2 * Math.tan(Math.PI / 12));
    fit(); wake();
  });
  resize.observe(canvas);
  const seen = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; if (visible) wake(); }); seen.observe(canvas);

  let dragging = false, last = 0;
  const move = (e: globalThis.PointerEvent) => { px = e.clientX / innerWidth - 0.5; py = e.clientY / innerHeight - 0.5; if (dragging) { spin = (e.clientX - last) * 0.009; last = e.clientX; } };
  const down = (e: globalThis.PointerEvent) => { dragging = true; last = e.clientX; canvas.setPointerCapture(e.pointerId); };
  const up = () => { dragging = false; };
  if (!still) { addEventListener('pointermove', move, { passive: true }); canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); }

  return {
    renew(p, to) {
      if (still) { setGlyphs(p); paint.color.set(to.body); wake(); return; }
      if (change && !change.swapped) setGlyphs(change.password);
      change = { t0: performance.now(), password: p, to: new T.Color(to.body), from: paint.color.clone(), swapped: false };
    },
    dive(t) { dive = t; },
    dispose() {
      cancelAnimationFrame(id); visible = false; resize.disconnect(); seen.disconnect(); removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      scene.traverse(o => { if (o instanceof T.Mesh) { o.geometry.dispose(); for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } } });
      env.dispose(); renderer.dispose();
    },
  };
}
