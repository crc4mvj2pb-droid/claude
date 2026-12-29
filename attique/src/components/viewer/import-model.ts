/** Lecture d'un modèle 3D existant : GLB, OBJ ou STL, posé au sol, centré et mis à l'échelle si besoin. */
import * as THREE from "three";

export async function loadModel(url: string, format: string, zUp: boolean): Promise<{ group: THREE.Group; note: string | null }> {
  const inner = new THREE.Group(), plain = () => new THREE.MeshStandardMaterial({ color: "#dcdedd", roughness: 0.85, side: THREE.DoubleSide });
  if (format === "glb") inner.add((await new (await import("three/examples/jsm/loaders/GLTFLoader.js")).GLTFLoader().loadAsync(url)).scene);
  else if (format === "obj") { const o = await new (await import("three/examples/jsm/loaders/OBJLoader.js")).OBJLoader().loadAsync(url); o.traverse((m) => { if (m instanceof THREE.Mesh) { m.material = plain(); if (!m.geometry.getAttribute("normal")) m.geometry.computeVertexNormals(); } }); inner.add(o); }
  else { const g = await new (await import("three/examples/jsm/loaders/STLLoader.js")).STLLoader().loadAsync(url); g.computeVertexNormals(); inner.add(new THREE.Mesh(g, plain())); }
  if (zUp) inner.rotation.x = -Math.PI / 2;
  inner.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(inner), s = b.getSize(new THREE.Vector3()), size = Math.max(s.x, s.y, s.z);
  if (!Number.isFinite(size) || size === 0) throw new Error("Le modèle est vide.");
  // Millimètres ou centimètres : ramenés en mètres.
  const k = size > 2000 ? 0.001 : size > 200 ? 0.01 : 1, c = b.getCenter(new THREE.Vector3());
  const group = new THREE.Group();
  inner.position.set(-c.x, -b.min.y, -c.z); group.scale.setScalar(k); group.add(inner);
  group.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; } });
  group.updateMatrixWorld(true);
  return { group, note: k === 1 ? null : `Modèle converti en mètres depuis des ${k === 0.001 ? "millimètres" : "centimètres"}.` };
}
