/** Décrit le film d'accueil : `npx tsx scripts/film-job.ts <dossier dump-samples> <job.json> <dossier images> <dossier flora>`. */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SAMPLES } from "../src/engine/samples";
const [dump, out, frames, flora] = process.argv.slice(2).map((p) => path.resolve(p)), m = SAMPLES[0].model;
const d = JSON.parse(readFileSync(`${dump}/horizon.json`, "utf8"));
const base = [0, 3.1];
writeFileSync(out, JSON.stringify({
  flora, glb: `${dump}/horizon.glb`, out: frames, width: 1280, height: 720, samples: 22, materials: d.materials, trees: d.trees, lights: d.lights,
  camera: { pos: [-3.5, 1.5, 24.5], target: [8.6, 4.1, 4], lens: 27, level: false },
  sun: { elevation: 7, azimuth: 236, clouds: 0.65, cloudColor: [2.2, 1.3, 0.75], haze: 2.4 }, exposure: -2.5, look: "AgX - High Contrast",
  grass: { count: 26000, children: 40, length: 0.05 }, backdrop: { x: 8.5, y: 4.2, radius: 20, trees: 260, clear: -125, clearWidth: 36, clearBeyond: 58 },
  blueprint: { x: -6, y: -8, w: 30, image: `${dump}/blueprint.png` },
  levels: m.levels.map((l, i) => ({ z: base[i], h: l.height, walls: l.walls.map((w) => ({ a: w.a, b: w.b, t: w.thickness, openings: w.openings.map((o) => ({ at: o.offset, w: o.width, h: o.height, s: o.sill })) })) })),
}));
