/** Rendu photoréaliste dans le navigateur : lancer de rayons progressif sur la carte graphique. */
import * as THREE from "three";
import { WebGLPathTracer } from "three-gpu-pathtracer";
import { buildMeshes, siteCenter } from "@/engine/build";
import type { CameraJob } from "@/engine/render-job";
import type { BuildingModel } from "@/engine/schema";
import { applyCut, disposeGroup, toGroup } from "./group";
import { lightAt, skyTexture } from "./sky";
import { setNight } from "./textures";

export type TraceOptions = { model?: BuildingModel; imported?: THREE.Group; camera: CameraJob; fov: number; hour: number; north: number; cut: number | null; furniture: boolean; width: number; height: number; samples: number };

export async function pathTrace(canvas: HTMLCanvasElement, o: TraceOptions, signal: AbortSignal, onProgress: (samples: number) => void): Promise<void> {
  const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1); renderer.setSize(o.width, o.height, false); renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), l = lightAt(o.hour, o.north), sky = skyTexture(l, 1024);
  scene.background = sky; scene.environment = sky; scene.backgroundIntensity = 1; scene.environmentIntensity = 1; renderer.toneMappingExposure = l.exposure * 1.1;
  setNight(l.night * 2.4);
  const mine: THREE.Object3D[] = [];
  let c = { x: 0, y: 0, radius: 10 };
  if (o.model) {
    c = siteCenter(o.model);
    const g = toGroup(buildMeshes(o.model, { furniture: o.furniture, leaves: 1.2, groundSize: c.radius * 9 }));
    applyCut(g, o.cut); mine.push(g); scene.add(g);
    for (const m of [...g.children]) if (!m.visible) g.remove(m);
  } else if (o.imported) {
    const b = new THREE.Box3().setFromObject(o.imported), s = b.getSize(new THREE.Vector3()); c = { x: 0, y: 0, radius: Math.hypot(s.x, s.z) / 2 };
    const floor = new THREE.Mesh(new THREE.CircleGeometry(c.radius * 12, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#b9bfc1", roughness: 1 }));
    mine.push(floor); scene.add(o.imported.clone(), floor);
  }
  const sun = new THREE.DirectionalLight(l.sunColor, l.sunIntensity);
  sun.position.set(c.x + l.sun.x * 50, l.sun.y * 50, c.y + l.sun.z * 50); sun.target.position.set(c.x, 0, c.y); scene.add(sun, sun.target);
  const cam = new THREE.PerspectiveCamera(o.fov, o.width / o.height, 0.05, 1000);
  cam.position.set(...o.camera.pos); cam.lookAt(...o.camera.target); cam.updateMatrixWorld(); scene.updateMatrixWorld(true);
  const pt = new WebGLPathTracer(renderer);
  pt.bounces = 5; pt.transmissiveBounces = 6; pt.filterGlossyFactor = 0.4; pt.tiles.set(o.width > 1400 ? 3 : 2, 2); pt.renderToCanvas = true; pt.rasterizeScene = false; pt.minSamples = 1; pt.fadeDuration = 0; pt.renderDelay = 0;
  try {
    pt.setScene(scene, cam);
    await new Promise<void>((ok, ko) => {
      const tick = () => {
        if (signal.aborted) return ok();
        try { pt.renderSample(); } catch (e) { return ko(e as Error); }
        onProgress(Math.floor(pt.samples));
        if (pt.samples >= o.samples) return ok();
        requestAnimationFrame(tick);
      };
      tick();
    });
  } finally {
    pt.dispose(); mine.forEach(disposeGroup); sky.dispose();
    // Le contexte reste vivant tant que l'image est affichée ; il est libéré avec le canvas.
    canvas.dispatchEvent(new Event("trace-end"));
  }
}
