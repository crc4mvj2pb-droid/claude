/** Part[] -> THREE.Group. Utilisé par la vue temps réel et par le rendu photoréaliste. */
import * as THREE from "three";
import type { Part } from "@/engine/mesh";
import { litMaterial, threeMaterial } from "./textures";

const INNER = new Set(["walls", "floor", "slab", "roof"]);
export function toGroup(parts: Part[]): THREE.Group {
  const g = new THREE.Group();
  for (const p of parts) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p.positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(p.normals, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(p.uvs, 2));
    geo.setIndex(p.indices);
    const inner = (INNER.has(p.layer) && p.material === "ceiling") || p.key.endsWith("|in") || (p.layer === "floor" && p.material !== "concrete");
    const mesh = new THREE.Mesh(geo, inner ? litMaterial(p.material) : threeMaterial(p.material));
    const glass = p.material === "glass" || p.material === "water";
    mesh.castShadow = !glass && p.layer !== "ground"; mesh.receiveShadow = !glass;
    mesh.name = p.key; mesh.userData = { layer: p.layer, level: p.level, material: p.material };
    if (glass) mesh.renderOrder = p.material === "water" ? 1 : 2;
    g.add(mesh);
  }
  return g;
}
export function disposeGroup(g: THREE.Object3D) { g.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); }

/** Vue coupée : ne garde que les niveaux jusqu'à `cut` inclus, toiture retirée. */
export function applyCut(g: THREE.Group, cut: number | null) {
  for (const o of g.children) {
    const { layer, level } = o.userData as { layer: string; level: number };
    o.visible = cut === null || layer === "site" || layer === "ground" || layer === "trees" || (layer === "slab" ? level <= cut : layer === "roof" ? false : level <= cut);
  }
}
