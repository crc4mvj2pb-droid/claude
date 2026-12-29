/** Écrit GLB, matières, éclairages et plans des projets de démonstration (images du site). */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { buildMeshes, siteCenter } from "../src/engine/build";
import { toGLB } from "../src/engine/export";
import { Mesher } from "../src/engine/mesh";
import { CYANOTYPE, PAPER, planSvg } from "../src/engine/plan-svg";
import { materialTable, roomLights } from "../src/engine/render-job";
import { SAMPLES } from "../src/engine/samples";
import { growTree } from "../src/engine/trees";

const dir = process.argv[2];
mkdirSync(dir, { recursive: true });
const far = (["round", "birch", "pine"] as const).flatMap((kind, i) => {
  const m = new Mesher();
  growTree(m, { x: 0, y: 0, h: 9, kind }, 0, 40 + i, 1.6);
  return m.list().map((p) => ({ ...p, key: `far|${kind}|${p.material}` }));
});
for (const s of SAMPLES) {
  const c = siteCenter(s.model);
  const parts = buildMeshes(s.model, { trees: false, groundSize: c.radius * 2.1 });
  // Chaque arbre séparément, à l'origine : la séquence peut les faire pousser.
  const trees = s.model.site.trees.flatMap((t, i) => {
    const m = new Mesher();
    growTree(m, { ...t, x: 0, y: 0 }, 0, i, 3);
    return m.list().map((p) => ({ ...p, key: `tree|${i}|${p.material}` }));
  });
  writeFileSync(`${dir}/${s.slug}.glb`, toGLB([...parts, ...trees, ...far]));
  writeFileSync(`${dir}/${s.slug}.json`, JSON.stringify({ materials: materialTable(), lights: roomLights(s.model), center: c, trees: s.model.site.trees, roof: s.model.levels.length }));
  s.model.levels.forEach((_, i) => {
    writeFileSync(`${dir}/${s.slug}-${i}-cyan.svg`, planSvg(s.model, i, CYANOTYPE).svg);
    writeFileSync(`${dir}/${s.slug}-${i}.svg`, planSvg(s.model, i, PAPER).svg);
  });
}
const h = SAMPLES[0].model;
await sharp(Buffer.from(planSvg(h, 0, { ...CYANOTYPE, scale: 90 }, { x: -6, y: -8, w: 30, h: 30 }).svg)).png().toFile(`${dir}/blueprint.png`);
