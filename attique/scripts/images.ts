/** Prépare les images du site à partir des rendus Cycles : npx tsx scripts/images.ts <dossier des rendus> <dossier de la séquence> */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { CYANOTYPE, planSvg } from "../src/engine/plan-svg";
import { SAMPLES, sample } from "../src/engine/samples";

const [finals, seq] = process.argv.slice(2), out = path.join("public", "images");
for (const d of ["plans", "seq", "seq-s"]) mkdirSync(path.join(out, d), { recursive: true });
for (const s of SAMPLES) writeFileSync(path.join(out, "plans", `${s.slug}.svg`), planSvg(s.model, 0, CYANOTYPE).svg);
const CROP = { left: 150, top: 0, width: 1266, height: 844 };
const frame = { x: -3.6, y: -2.6, w: 24, h: 16 };
await sharp(Buffer.from(planSvg(sample("horizon")!.model, 0, CYANOTYPE, frame).svg)).resize(1680, 1120).webp({ quality: 88 }).toFile(path.join(out, "plan-cut.webp"));
for (const f of ["hero-dusk", "hero-gold", "hero-day", "hero-portrait", "hero-depth", "longere", "provence", "grange", "residence", "patio", "interior", "cut"]) {
  const src = [...(f === "cut" ? [path.join(finals, "cut2.png")] : []), path.join(finals, `${f}.png`), path.join(finals, `p_${f}.png`)].find(existsSync);
  // Le mas : recadré au-dessus du bord du terrain.
  if (src) await (f === "provence" ? sharp(src).extract(CROP) : sharp(src)).webp({ quality: f === "hero-depth" ? 70 : 82, effort: 5 }).toFile(path.join(out, `${f}.webp`)); else console.log("manquant :", f);
}
for (const f of readdirSync(seq).filter((q) => q.endsWith(".png"))) {
  const n = f.replace(".png", ".webp");
  await sharp(path.join(seq, f)).webp({ quality: 72 }).toFile(path.join(out, "seq", n));
  await sharp(path.join(seq, f)).resize(860).webp({ quality: 66 }).toFile(path.join(out, "seq-s", n));
}
