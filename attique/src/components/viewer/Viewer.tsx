"use client";
import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { EffectComposer, N8AO, SMAA, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { buildMeshes, siteCenter } from "@/engine/build";
import { distToWall, wallFrame } from "@/engine/geom2d";
import type { CameraJob } from "@/engine/render-job";
import { levelElevation, type BuildingModel, type Pt, type Room } from "@/engine/schema";
import { applyCut, disposeGroup, toGroup } from "./group";
import { lightAt, skyTexture } from "./sky";
import { setNight } from "./textures";

export type ViewMode = "orbit" | "walk";
export type Pick = { kind: "opening" | "wall"; level: number; wallId: string; openingId?: string } | null;
export type ViewerApi = {
  camera(): CameraJob & { ratio: number };
  snapshot(): Promise<Blob | null>;
  goTo(room: Room, level: number): void;
  frame(preset: "front" | "corner" | "top" | "back"): void;
};
type Props = {
  model?: BuildingModel; imported?: THREE.Group; mode?: ViewMode; cut?: number | null; walkLevel?: number; hour?: number; north?: number; furniture?: boolean; selection?: Pick;
  onPick?: (p: Pick) => void; api?: RefObject<ViewerApi | null>; interactive?: boolean; light?: boolean; autoRotate?: boolean; className?: string; paused?: boolean; label?: string;
};

export function Viewer(props: Props) {
  const [ok, setOk] = useState(true);
  useEffect(() => { try { setOk(!!document.createElement("canvas").getContext("webgl2")); } catch { setOk(false); } }, []);
  if (!ok) return <div className={`viewer viewer-off ${props.className ?? ""}`}><p>La vue 3D demande WebGL 2, que ce navigateur ne propose pas ou a désactivé. Vos projets et vos exports restent accessibles.</p></div>;
  return (
    <div className={`viewer ${props.className ?? ""}`} role="application" aria-label={props.label ?? "Vue 3D du bâtiment. Glissez pour tourner, molette ou pincement pour zoomer."}>
      <Canvas shadows={{ type: THREE.PCFShadowMap }} dpr={[1, props.light ? 1.5 : 1.75]} frameloop={props.paused ? "never" : "always"} gl={{ antialias: !!props.light, preserveDrawingBuffer: true, powerPreference: "high-performance", toneMapping: props.light ? THREE.NeutralToneMapping : THREE.NoToneMapping }} camera={{ fov: 38, near: 0.1, far: 900 }}>
        <World {...props} />
      </Canvas>
    </div>
  );
}

function World(props: Props) {
  const { model, imported, mode = "orbit", cut = null, hour = 15, north = 0, furniture = true, selection, onPick, api, interactive = true, light = false, autoRotate = false, walkLevel = 0 } = props;
  const { scene, camera, gl, size } = useThree();
  const controls = useRef<CameraControls>(null);
  const center = useMemo(() => {
    if (model) { const c = siteCenter(model); return { x: c.x, z: c.y, r: c.radius, h: c.height }; }
    const b = new THREE.Box3().setFromObject(imported ?? new THREE.Group()), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    return { x: c.x || 0, z: c.z || 0, r: Math.max(2, Math.hypot(s.x, s.z) / 2) || 8, h: s.y || 4 };
  }, [model, imported]);

  // Le bâtiment suit chaque modification ; les arbres, plus lourds, seulement quand le terrain change.
  const body = useMemo(() => (model ? toGroup(buildMeshes(model, { trees: false, furniture })) : null), [model, furniture]);
  const treeKey = model ? JSON.stringify([model.site.trees, light]) : "";
  const trees = useMemo(() => (model ? toGroup(buildMeshes({ ...model, levels: [{ ...model.levels[0], walls: [], rooms: [] }], volumes: [], site: { ...model.site, pool: null } }, { ground: false, leaves: light ? 1.6 : 2.8 }).filter((p) => p.layer === "trees")) : null), [treeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (body) disposeGroup(body); }, [body]);
  useEffect(() => () => { if (trees) disposeGroup(trees); }, [trees]);
  useEffect(() => { if (body) applyCut(body, cut); }, [body, cut]);

  // Lumière et ciel.
  const l = useMemo(() => lightAt(hour, north), [hour, north]);
  useEffect(() => {
    const tex = skyTexture(l, light ? 512 : 1024);
    scene.background = tex; scene.environment = tex; scene.backgroundIntensity = l.exposure; scene.environmentIntensity = l.env * l.exposure * (mode === "walk" ? 0.45 : 1);
    scene.fog = new THREE.Fog(l.fog.clone().multiplyScalar(l.exposure), center.r * 3, center.r * 15);
    setNight(l.night * (mode === "walk" ? 0.32 : 1.5));
    return () => tex.dispose();
  }, [l, scene, light, center.r, mode]);

  const first = useRef(true);
  const place = (preset: "front" | "corner" | "top" | "back", smooth: boolean) => {
    const c = controls.current;
    if (!c) return;
    const cam = camera as THREE.PerspectiveCamera, half = Math.atan(Math.tan((19 * Math.PI) / 180) * cam.aspect);
    // La distance suit la dimension la plus serrée de l'écran : la maison tient aussi en portrait.
    const d = Math.max(center.r * 2.35, center.h * 3, (center.r * 1.02) / Math.tan(half)), y = center.h * 0.42;
    const p: Record<string, [number, number, number]> = { front: [0, d * 0.09, d], corner: [-d * 0.6, d * 0.17, d * 0.84], back: [d * 0.52, d * 0.2, -d * 0.88], top: [0.01, d * 1.18, d * 0.06] };
    const v = p[preset];
    void c.setLookAt(center.x + v[0], y + v[1], center.z + v[2], center.x, preset === "top" ? 0 : y, center.z, smooth);
  };
  const walk = useRef({ pos: new THREE.Vector3(), goal: null as THREE.Vector3 | null, yaw: 0, pitch: 0 });

  useEffect(() => {
    if (mode === "orbit") { place(cut !== null ? "top" : "corner", !first.current); first.current = false; }
  }, [mode, cut !== null, model?.levels.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const enter = (room: Room | undefined, level: number) => {
    if (!model) return;
    const xs = room?.polygon.map((p) => p[0]) ?? [center.x], ys = room?.polygon.map((p) => p[1]) ?? [center.z];
    const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cy = ys.reduce((a, b) => a + b, 0) / ys.length;
    // Se place dans un angle dégagé et regarde vers le centre de la pièce.
    const corner = room ? [...room.polygon].sort((a, b) => Math.hypot(b[0] - cx, b[1] - cy) - Math.hypot(a[0] - cx, a[1] - cy))[0] : [cx, cy + 2];
    const L = Math.hypot(corner[0] - cx, corner[1] - cy) || 1, k = Math.max(0.2, (L - 0.95) / L);
    const x = cx + (corner[0] - cx) * k, z = cy + (corner[1] - cy) * k, w = walk.current;
    w.pos.set(x, levelElevation(model, level) + 1.6, z); w.goal = null; w.yaw = Math.atan2(-(cx - x), -(cy - z)); w.pitch = -0.06;
  };
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.fov = mode === "walk" ? 66 : 38; cam.updateProjectionMatrix();
    if (mode === "walk" && model) { const lv = model.levels[walkLevel] ?? model.levels[0]; enter(lv.rooms.find((r) => r.type === "living") ?? lv.rooms[0], walkLevel); }
  }, [mode, walkLevel]); // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(api, () => ({
    camera() {
      const cam = camera as THREE.PerspectiveCamera, dir = cam.getWorldDirection(new THREE.Vector3()), p = cam.position, d = mode === "walk" ? 4 : center.r * 2;
      return { pos: [p.x, p.y, p.z], target: [p.x + dir.x * d, p.y + dir.y * d, p.z + dir.z * d], lens: (36 / 2 / Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, cam.aspect), level: false, ratio: cam.aspect };
    },
    snapshot: () => new Promise((ok) => gl.domElement.toBlob(ok, "image/png")),
    goTo: enter,
    frame: (p) => place(p, true),
  }), [camera, gl, mode, model, center, size]); // eslint-disable-line react-hooks/exhaustive-deps

  const down = useRef({ x: 0, y: 0 });
  const click = (e: ThreeEvent<PointerEvent>) => {
    if (Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) > 5) return;
    e.stopPropagation();
    if (!model) return;
    if (mode === "walk") { if (e.face && e.face.normal.y > 0.8) walk.current.goal = new THREE.Vector3(e.point.x, walk.current.pos.y, e.point.z); return; }
    if (!onPick) return;
    const hit = e.intersections.find((i) => i.object.visible && !["glass"].includes(i.object.userData.material as string)) ?? e.intersections[0];
    const open = e.intersections[0]?.object.userData.layer === "openings" ? e.intersections[0] : hit;
    const { layer, level } = (open.object.userData ?? {}) as { layer?: string; level?: number };
    onPick(layer === "walls" || layer === "openings" ? pickAt(model, level!, [open.point.x, open.point.z], open.point.y) : null);
  };

  const s = center.r * 1.9;
  return (
    <>
      <directionalLight key={`${Math.round(s)}`} position={[center.x + l.sun.x * s * 2, l.sun.y * s * 2, center.z + l.sun.z * s * 2]} color={l.sunColor} intensity={l.sunIntensity * l.exposure} castShadow shadow-mapSize={light ? [2048, 2048] : [4096, 4096]} shadow-bias={-0.0004} shadow-normalBias={0.035} shadow-radius={3}
        shadow-camera-left={-s} shadow-camera-right={s} shadow-camera-top={s} shadow-camera-bottom={-s} shadow-camera-near={0.5} shadow-camera-far={s * 4.5} target-position={[center.x, 0, center.z]}>
        <Aim x={center.x} z={center.z} />
      </directionalLight>
      {/* À l'intérieur, la lumière rebondit sur des murs clairs : le ciel seul rendrait les pièces froides et sombres. */}
      {mode === "walk" && <hemisphereLight args={["#fff6ea", "#f3dfc4", 1.9 - l.night * 0.9]} />}
      <group onPointerDown={(e) => { down.current = { x: e.clientX, y: e.clientY }; }} onPointerUp={interactive ? click : undefined}>
        {body && <primitive object={body} />}
      </group>
      {trees && mode === "orbit" && <primitive object={trees} />}
      {trees && mode === "walk" && <primitive object={trees} />}
      {imported && <><primitive object={imported} /><mesh rotation-x={-Math.PI / 2} position={[center.x, -0.01, center.z]} receiveShadow><circleGeometry args={[Math.max(420, center.r * 12), 64]} /><meshStandardMaterial color="#b9bfc1" roughness={1} /></mesh></>}
      {model && <mesh rotation-x={-Math.PI / 2} position={[center.x, -0.2, center.z]} receiveShadow><circleGeometry args={[Math.max(420, center.r * 14), 64]} /><meshStandardMaterial color={model.site.ground === "gravel" ? "#a59d8e" : "#5c7440"} roughness={1} /></mesh>}
      {model && selection && <Highlight model={model} pick={selection} />}
      {mode === "orbit" && <CameraControls ref={controls} makeDefault enabled={interactive || autoRotate} minDistance={center.r * 0.35} maxDistance={center.r * 9} maxPolarAngle={Math.PI / 2 - 0.02} smoothTime={0.35} draggingSmoothTime={0.09} dollySpeed={0.6}
        mouseButtons={{ left: CameraControlsImpl.ACTION.ROTATE, right: CameraControlsImpl.ACTION.TRUCK, middle: CameraControlsImpl.ACTION.TRUCK, wheel: CameraControlsImpl.ACTION.DOLLY }} />}
      {mode === "walk" && model && <Walk model={model} level={walkLevel} state={walk.current} />}
      {autoRotate && <Rotate controls={controls} />}
      {!light && <EffectComposer multisampling={0} enableNormalPass={false}><N8AO aoRadius={1.1} intensity={2.4} distanceFalloff={0.6} quality="medium" halfRes /><ToneMapping mode={ToneMappingMode.NEUTRAL} /><SMAA /></EffectComposer>}
    </>
  );
}

function Aim({ x, z }: { x: number; z: number }) {
  const ref = useRef<THREE.Object3D>(null);
  useFrame(() => { const l = ref.current?.parent as THREE.DirectionalLight | null; if (l) { l.target.position.set(x, 0, z); l.target.updateMatrixWorld(); } });
  return <object3D ref={ref} />;
}
function Rotate({ controls }: { controls: RefObject<CameraControls | null> }) {
  const still = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  useFrame((_, dt) => { if (!still) void controls.current?.rotate(dt * 0.06, 0, false); });
  return null;
}

function pickAt(model: BuildingModel, level: number, p: Pt, y: number): Pick {
  const lv = model.levels[level];
  if (!lv) return null;
  let best: { id: string; d: number } | null = null, w0 = lv.walls[0];
  for (const w of lv.walls) { const d = distToWall(p, w) - w.thickness / 2; if (!best || d < best.d) { best = { id: w.id, d }; w0 = w; } }
  if (!best || best.d > 0.4) return null;
  const { u } = wallFrame(w0), t = (p[0] - w0.a[0]) * u[0] + (p[1] - w0.a[1]) * u[1], h = y - levelElevation(model, level);
  const o = w0.openings.find((q) => Math.abs(q.offset - t) < q.width / 2 + 0.06 && h > q.sill - 0.08 && h < q.sill + q.height + 0.08);
  return o ? { kind: "opening", level, wallId: best.id, openingId: o.id } : { kind: "wall", level, wallId: best.id };
}

function Highlight({ model, pick }: { model: BuildingModel; pick: NonNullable<Pick> }) {
  const lv = model.levels[pick.level], w = lv?.walls.find((q) => q.id === pick.wallId);
  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []), edges = useMemo(() => new THREE.EdgesGeometry(box), [box]);
  if (!w) return null;
  const { len, u } = wallFrame(w), o = w.openings.find((q) => q.id === pick.openingId);
  const z = levelElevation(model, pick.level), t = o ? o.offset : len / 2, dims: [number, number, number] = o ? [o.width + 0.1, o.height + 0.1, w.thickness + 0.14] : [len + 0.04, lv.height + 0.02, w.thickness + 0.06];
  const pos: [number, number, number] = [w.a[0] + u[0] * t, z + (o ? o.sill + o.height / 2 : lv.height / 2), w.a[1] + u[1] * t];
  return (
    <group position={pos} rotation-y={-Math.atan2(u[1], u[0])} scale={dims}>
      <mesh geometry={box} raycast={() => null}><meshBasicMaterial color="#ffb55e" transparent opacity={0.16} depthWrite={false} toneMapped={false} /></mesh>
      <lineSegments geometry={edges} raycast={() => null} renderOrder={9}><lineBasicMaterial color="#ffb55e" depthTest={false} transparent toneMapped={false} /></lineSegments>
    </group>
  );
}

/** Visite à hauteur d'œil : glisser pour regarder, flèches ou ZQSD/WASD pour marcher, clic au sol pour avancer. */
function Walk({ model, level, state }: { model: BuildingModel; level: number; state: { pos: THREE.Vector3; goal: THREE.Vector3 | null; yaw: number; pitch: number } }) {
  const { gl, camera } = useThree(), keys = useRef(new Set<string>());
  useEffect(() => {
    const el = gl.domElement; let drag: { x: number; y: number; id: number } | null = null;
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
    const kd = (e: KeyboardEvent) => { if (typing(e)) return; if (e.code.startsWith("Arrow")) e.preventDefault(); keys.current.add(e.code); };
    const ku = (e: KeyboardEvent) => keys.current.delete(e.code), blur = () => keys.current.clear();
    const pd = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; };
    const pm = (e: PointerEvent) => { if (!drag || drag.id !== e.pointerId) return; const k = e.pointerType === "touch" ? 0.005 : 0.0032; state.yaw += (e.clientX - drag.x) * k; state.pitch = Math.max(-1.1, Math.min(1.1, state.pitch + (e.clientY - drag.y) * k)); drag = { x: e.clientX, y: e.clientY, id: drag.id }; };
    const pu = () => { drag = null; };
    const wh = (e: WheelEvent) => { e.preventDefault(); const f = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw)); state.goal = null; step(model, level, state.pos, f.multiplyScalar(-Math.sign(e.deltaY) * 0.25)); };
    addEventListener("keydown", kd); addEventListener("keyup", ku); addEventListener("blur", blur); el.addEventListener("pointerdown", pd); addEventListener("pointermove", pm); addEventListener("pointerup", pu); addEventListener("pointercancel", pu); el.addEventListener("wheel", wh, { passive: false });
    return () => { removeEventListener("keydown", kd); removeEventListener("keyup", ku); removeEventListener("blur", blur); el.removeEventListener("pointerdown", pd); removeEventListener("pointermove", pm); removeEventListener("pointerup", pu); removeEventListener("pointercancel", pu); el.removeEventListener("wheel", wh); };
  }, [gl, model, level, state]);
  useFrame((_, dt) => {
    const k = keys.current, d = Math.min(dt, 0.05), v = (a: string[]) => a.some((c) => k.has(c));
    const f = (v(["ArrowUp", "KeyW"]) ? 1 : 0) - (v(["ArrowDown", "KeyS"]) ? 1 : 0), s = (v(["KeyD"]) ? 1 : 0) - (v(["KeyA"]) ? 1 : 0), t = (v(["ArrowLeft"]) ? 1 : 0) - (v(["ArrowRight"]) ? 1 : 0);
    state.yaw += t * d * 1.6;
    if (f || s) { state.goal = null; step(model, level, state.pos, new THREE.Vector3(-Math.sin(state.yaw) * f + Math.cos(state.yaw) * s, 0, -Math.cos(state.yaw) * f - Math.sin(state.yaw) * s).normalize().multiplyScalar(d * 2.4)); }
    else if (state.goal) { const g = state.goal.clone().sub(state.pos), L = g.length(); if (L < 0.05) state.goal = null; else { const before = state.pos.clone(); step(model, level, state.pos, g.multiplyScalar(Math.min(1, (d * 3.2) / L))); if (before.distanceTo(state.pos) < d * 0.3) state.goal = null; } }
    camera.position.lerp(state.pos, 1 - Math.exp(-d * 14)); if (camera.position.distanceTo(state.pos) > 6) camera.position.copy(state.pos);
    camera.rotation.set(state.pitch, state.yaw, 0, "YXZ");
  });
  return null;
}
/** Déplacement avec collisions : on franchit portes, passages et baies, pas les murs. */
function step(model: BuildingModel, level: number, pos: THREE.Vector3, move: THREE.Vector3) {
  const lv = model.levels[level], R = 0.24, y = levelElevation(model, level);
  pos.add(move); pos.y = y + 1.6;
  for (let pass = 0; pass < 2; pass++) for (const w of lv.walls) {
    const { len, u, n } = wallFrame(w), dx = pos.x - w.a[0], dz = pos.z - w.a[1], t = dx * u[0] + dz * u[1], q = dx * n[0] + dz * n[1], m = w.thickness / 2 + R;
    if (t < -R || t > len + R || Math.abs(q) >= m) continue;
    if (w.openings.some((o) => o.sill < 0.3 && o.kind !== "window" && o.kind !== "garage" && Math.abs(t - o.offset) < o.width / 2 - 0.1)) continue;
    const push = (q >= 0 ? 1 : -1) * m - q;
    pos.x += n[0] * push; pos.z += n[1] * push;
  }
}
