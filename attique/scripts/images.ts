/** Prépare les images du site à partir des rendus Cycles : npx tsx scripts/images.ts <dossier des rendus> */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp, { type Region } from "sharp";
import { CYANOTYPE, planSvg } from "../src/engine/plan-svg";
import { SAMPLES, sample } from "../src/engine/samples";

const [finals] = process.argv.slice(2), out = path.join("public", "images");
mkdirSync(path.join(out, "plans"), { recursive: true });
for (const s of SAMPLES) writeFileSync(path.join(out, "plans", `${s.slug}.svg`), planSvg(s.model, 0, CYANOTYPE).svg);
/** Recadrages au-dessus du bord du terrain. */
const CROP: Record<string, Region> = { provence: { left: 150, top: 0, width: 1266, height: 844 }, residence: { left: 170, top: 0, width: 1260, height: 840 } };
const frame = { x: -3.6, y: -2.6, w: 24, h: 16 };
await sharp(Buffer.from(planSvg(sample("horizon")!.model, 0, CYANOTYPE, frame).svg)).resize(1680, 1120).webp({ quality: 88 }).toFile(path.join(out, "plan-cut.webp"));
for (const f of ["hero-dusk", "longere", "provence", "grange", "residence", "patio", "interior", "cut"]) {
  const src = [...(f === "cut" ? [path.join(finals, "cut2.png")] : []), path.join(finals, `${f}.png`), path.join(finals, `p_${f}.png`)].find(existsSync);
  if (src) await (CROP[f] ? sharp(src).extract(CROP[f]) : sharp(src)).webp({ quality: 82, effort: 5 }).toFile(path.join(out, `${f}.webp`)); else console.log("manquant :", f);
}
