import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const LIQUID: Record<string, [string, number]> = { paris: ["#cfc09a", 3.4], london: ["#e8c987", 3.4], rome: ["#b8c06e", 3.4], tokyo: ["#efb4b1", 3.6], mexico: ["#ef9a5a", 2.9], "new-york": ["#c28f58", 3] };
type Opt = { dark: boolean; glow: string; bg: string; still: boolean };

/** Studio lumineux : boîtes à lumière servant d'environnement, donc de reflets dans le verre. */
function studio(r: THREE.WebGLRenderer, o: Opt) {
  const s = new THREE.Scene(), base = new THREE.Color(o.bg);
  s.background = base.clone().multiplyScalar(o.dark ? 1.6 : 0.9);
  const box = (w: number, h: number, p: [number, number, number], k: number, c = "#fff") => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...p); m.lookAt(0, 0, 0); s.add(m);
  };
  box(5, 13, [-9, 2, 4], 9, "#fff6ea"); box(2.2, 14, [10, 1, 1.5], 8, "#eef4ff"); box(0.7, 12, [5, 1, 9], 6); box(9, 6, [0, 11, 0], 4); box(10, 8, [0, 1, -12], o.dark ? 1.2 : 2.2, o.glow);
  const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, 0.012);
  p.dispose(); s.traverse((n) => { if (n instanceof THREE.Mesh) { n.geometry.dispose(); (n.material as THREE.Material).dispose(); } });
  return t;
}

export async function mountViewer(host: HTMLElement, slug: string, o: Opt) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  const coarse = matchMedia("(pointer: coarse)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
  renderer.toneMapping = THREE.LinearToneMapping; renderer.toneMappingExposure = 1; // linéaire : le fond vu à travers le verre garde exactement la couleur de la page
  renderer.transmissionResolutionScale = coarse ? 0.5 : 0.85;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 1, 200);
  // La transmission du verre réfracte la scène : elle a besoin d'un fond opaque. Un halo derrière le flacon, qui rejoint la couleur de la page aux bords.
  const halo = document.createElement("canvas"); halo.width = halo.height = 512; const hg = halo.getContext("2d")!;
  const paint = () => {
    const asp = Math.max(0.3, (host.clientWidth || 1) / (host.clientHeight || 1)); hg.setTransform(1, 0, 0, 1, 0, 0); hg.fillStyle = o.bg; hg.fillRect(0, 0, 512, 512);
    const rx = asp > 1 ? 1 / asp : 1, ry = asp > 1 ? 1 : asp; hg.setTransform(rx, 0, 0, ry, 256, 250); const r = hg.createRadialGradient(0, 0, 0, 0, 0, 250);
    const mix = (k: number) => `#${new THREE.Color(o.bg).convertLinearToSRGB().lerp(new THREE.Color(o.glow).convertLinearToSRGB(), k).convertSRGBToLinear().getHexString()}`, k = o.dark ? 0.62 : 0.4;
    for (let i = 0; i <= 10; i++) { const x = i / 10; r.addColorStop(x, mix(k * (0.5 + 0.5 * Math.cos(Math.PI * x)))); } hg.fillStyle = r; hg.fillRect(-2000, -2000, 4000, 4000);
  };
  const back = new THREE.CanvasTexture(halo); back.colorSpace = THREE.SRGBColorSpace; scene.background = back;
  const env = studio(renderer, o); scene.environment = env.texture;

  const [gltf, label] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/models/flacon.glb"),
    new THREE.TextureLoader().loadAsync(`/labels/${slug}.webp`),
  ]);
  label.colorSpace = THREE.SRGBColorSpace; label.flipY = false; label.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const [tint] = LIQUID[slug] ?? ["#e6dcc4", 3.4];
  const glass = { roughness: 0.015, metalness: 0, transmission: 1, ior: 1.5, specularIntensity: 1, envMapIntensity: 1.15 };
  const MAT: Record<string, THREE.Material> = {
    Glass: new THREE.MeshPhysicalMaterial({ ...glass, thickness: 0.5, attenuationColor: new THREE.Color(o.dark ? "#e9f3ee" : "#b9cfc4"), attenuationDistance: o.dark ? 14 : 3, depthWrite: false }),
    GlassInner: new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.16, roughness: 0.02, metalness: 0, side: THREE.BackSide, envMapIntensity: 1.6, depthWrite: false }),
    // Le jus absorbe la lumière (multiplication). Hors de la file « transparente », sinon la passe de transmission du verre l'ignorerait.
    Liquid: new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).lerp(new THREE.Color("#fff"), o.dark ? 0.1 : 0.5), blending: THREE.MultiplyBlending, premultipliedAlpha: true, depthWrite: false, toneMapped: false }),
    Tube: new THREE.MeshPhysicalMaterial({ color: "#d8d3c8", roughness: 0.25, envMapIntensity: 0.6 }),
    Pump: new THREE.MeshStandardMaterial({ color: "#b9b4aa", metalness: 1, roughness: 0.25 }), Collar: new THREE.MeshStandardMaterial({ color: "#c9c4ba", metalness: 1, roughness: 0.2 }),
    Cap: new THREE.MeshPhysicalMaterial({ color: "#0b0a09", roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.12 }),
    Label: new THREE.MeshStandardMaterial({ map: label, roughness: 0.8, envMap: env.texture, envMapIntensity: o.dark ? 0.8 : 0.66 }),
  };
  // Un verre clair se lit par ses bords : ils s'assombrissent sur fond clair, s'éclairent sur fond sombre. Sans cela, la base épaisse se confond avec la page.
  MAT.Glass!.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `#include <opaque_fragment>
      float rim = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.2);
      ${o.dark ? "gl_FragColor.rgb += vec3(0.30, 0.29, 0.27) * rim;" : "gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.30, 0.33, 0.32), rim * 0.85);"}`);
  };
  const model = gltf.scene, pivot = new THREE.Group();
  model.traverse((n) => { if (n instanceof THREE.Mesh) { const m = MAT[n.name] ?? MAT[n.parent?.name ?? ""]; if (m) n.material = m; if (m === MAT.Liquid) n.renderOrder = 1; } });
  const bb = new THREE.Box3().setFromObject(model), c = bb.getCenter(new THREE.Vector3());
  model.position.sub(c); pivot.add(model); scene.add(pivot);
  // ombre de contact
  const cv = document.createElement("canvas"); cv.width = cv.height = 256;
  const g = cv.getContext("2d")!, gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, `rgba(0,0,0,${o.dark ? 0.75 : 0.42})`); gr.addColorStop(0.45, `rgba(0,0,0,${o.dark ? 0.35 : 0.14})`); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 12.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = bb.min.y - c.y - 0.02; pivot.add(shadow);

  let yaw = -0.45, pitch = 0.1, vy = 0, ty = -0.45, tp = 0.1, dist2 = 42, td = 42, drag = false, touched = o.still, visible = true, raf = 0, last = 0;
  const pts = new Map<number, { x: number; y: number }>(); let pinch = 0;
  const size = () => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = Math.min(34, Math.max(15.5, 13.5 / Math.min(1, w / h))); cam.updateProjectionMatrix(); paint(); back.needsUpdate = true; wake();
  };
  const frame = (t: number) => {
    raf = 0; const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
    if (!drag) { ty += vy * dt; vy *= Math.exp(-3.2 * dt); if (!touched) ty += dt * 0.28; }
    const k = 1 - Math.exp(-9 * dt); yaw += (ty - yaw) * k; pitch += (tp - pitch) * k; dist2 += (td - dist2) * k;
    pivot.rotation.y = yaw; cam.position.set(0, Math.sin(pitch) * dist2, Math.cos(pitch) * dist2); cam.lookAt(0, (42 - dist2) * 0.03, 0);
    renderer.render(scene, cam);
    if (visible && (!touched || drag || Math.abs(ty - yaw) + Math.abs(tp - pitch) + Math.abs(vy) + Math.abs(td - dist2) > 0.002)) raf = requestAnimationFrame(frame);
  };
  function wake() { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  const el = renderer.domElement; el.style.cssText = "width:100%;height:100%;display:block"; host.replaceChildren(el);
  const gap = () => { const [a, b] = [...pts.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const down = (e: PointerEvent) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId); drag = touched = true; vy = 0; pinch = gap(); wake(); };
  const move = (e: PointerEvent) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pts.size > 1) { const n = gap(); if (pinch) td = clamp(td * (pinch / n), 17, 48); pinch = n; }
    else { ty += dx * 0.0085; vy = dx * 0.32; if (e.pointerType === "mouse") tp = clamp(tp + dy * 0.004, -0.18, 0.75); }
    wake();
  };
  const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; drag = pts.size > 0; wake(); };
  const clamp = THREE.MathUtils.clamp;
  el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  const ro = new ResizeObserver(size); ro.observe(host);
  const io = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; if (visible) wake(); }); io.observe(host);
  size();
  return {
    control: {
      zoom: (d: number) => { td = clamp(td - d * 7, 17, 48); touched = true; wake(); }, spin: (d: number) => { ty += d; touched = true; wake(); },
      reset: () => { ty = Math.round(yaw / (Math.PI * 2)) * Math.PI * 2; tp = 0.06; td = 42; vy = 0; touched = true; wake(); },
    },
    dispose: () => {
      cancelAnimationFrame(raf); visible = false; ro.disconnect(); io.disconnect();
      scene.traverse((n) => { if (n instanceof THREE.Mesh) n.geometry.dispose(); }); Object.values(MAT).forEach((m) => m.dispose()); label.dispose(); env.dispose(); back.dispose(); renderer.dispose(); renderer.forceContextLoss(); el.remove();
    },
  };
}
