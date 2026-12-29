/**
 * Prépare la végétation du film : node scripts/film-flora.mjs <paquet @dgreenheck/ez-tree 1.1.0 décompressé> <dossier de sortie>
 * Demande @gltf-transform/core, @gltf-transform/extensions et draco3dgltf (npm install --no-save).
 */
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco from "draco3dgltf";
const [pkg, out] = process.argv.slice(2).map((p) => path.resolve(p)), tex = path.join(out, "tex");
mkdirSync(tex, { recursive: true });
// ez-tree attend un navigateur : on lui donne le strict nécessaire pour charger ses textures à vide.
const dom = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }), createElement: () => ({ getContext: () => null, style: {} }) };
Object.assign(globalThis, { document: dom, self: globalThis, window: globalThis });
// Copie voisine de ce script : le paquet décompressé doit retrouver la dépendance three du projet.
const near = path.join(import.meta.dirname, "_ez-tree.mjs"); copyFileSync(path.join(pkg, "build/ez-tree.es.js"), near);
const { Tree } = await import(pathToFileURL(near).href), index = {}; rmSync(near);
for (const [id, preset, seed] of [["oak1", "Oak Medium", 11], ["oak2", "Oak Large", 5], ["ash1", "Ash Medium", 23], ["ash2", "Ash Large", 8], ["aspen1", "Aspen Medium", 3], ["aspen2", "Aspen Large", 14], ["pine1", "Pine Medium", 7], ["pine2", "Pine Large", 2], ["bush1", "Bush 1", 4], ["bush2", "Bush 2", 9], ["bush3", "Bush 3", 6]]) {
  const t = new Tree(); t.loadPreset(preset); t.options.seed = seed * 1000 + 17; t.generate();
  const o = { leaf: t.options.leaves.type, bark: t.options.bark.type };
  for (const [k, m] of [["b", t.branchesMesh], ["l", t.leavesMesh]]) {
    const g = m.geometry, save = (n, a) => writeFileSync(path.join(out, `${id}_${k}_${n}`), Buffer.from(a.buffer));
    for (const a of ["position", "uv", "normal"]) save(`${a}.f32`, new Float32Array(g.attributes[a].array));
    save("index.u32", new Uint32Array(g.index.array)); o[k] = g.index.count / 3;
  }
  const q = t.branchesMesh.geometry.attributes.position.array; o.h = 0; for (let i = 1; i < q.length; i += 3) o.h = Math.max(o.h, q[i]);
  index[id] = o;
}
writeFileSync(path.join(out, "index.json"), JSON.stringify(index));
for (const [dir, re] of [["src/lib/assets/bark", /color|normal/], ["src/lib/assets/leaves", /\.png$/], ["src/app/public", /^(grass\.(jpg|glb)|dirt_(color|normal)\.jpg|flower_.*\.glb|rock.*\.glb)$/]]) for (const f of readdirSync(path.join(pkg, dir))) if (re.test(f)) copyFileSync(path.join(pkg, dir, f), path.join(tex, f));
// Blender (module Python) ne lit pas les maillages Draco.
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "draco3d.decoder": await draco.createDecoderModule() });
for (const f of readdirSync(tex).filter((n) => n.endsWith(".glb"))) { const d = await io.read(path.join(tex, f)); for (const e of d.getRoot().listExtensionsUsed()) if (e.extensionName === "KHR_draco_mesh_compression") e.dispose(); await io.write(path.join(tex, f), d); }
console.log(Object.keys(index).length, "plantes,", readFileSync(path.join(out, "index.json")).length, "octets d'index");
