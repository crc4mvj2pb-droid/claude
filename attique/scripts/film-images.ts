/**
 * Convertit pour le site les vues produites par film-tween.py :
 *   npx tsx scripts/film-images.ts <dossier des vues> <vues par image calculée = 12>
 */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
const [src, step = "12"] = process.argv.slice(2), files = readdirSync(src).filter((f) => /^\d{4}\.png$/.test(f)).sort();
sharp.concurrency(1);
// Étalonnage de tirage photo : un peu plus de contraste et de chaleur, bords assombris, netteté rendue après réduction.
const vignette = (w: number) => Buffer.from(`<svg width="${w}" height="${Math.round((w * 9) / 16)}" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="g" r="0.75"><stop offset="0.55" stop-color="#fff"/><stop offset="1" stop-color="#c4c8cf"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
const print = async (file: string, width: number, quality: number) => {
  const flat = await sharp(file).removeAlpha().resize(width).linear([1.16, 1.14, 1.105], [-10, -10, -9]).sharpen({ sigma: 0.7, m1: 0.5, m2: 1 }).png({ compressionLevel: 0 }).toBuffer();
  return sharp(flat).composite([{ input: vignette(width), blend: "multiply" }]).modulate({ saturation: 1.08 }).webp({ quality, effort: 4 });
};
for (const [dir, width, quality] of [["film", 1600, 62], ["film-s", 860, 58]] as const) {
  const out = path.join("public/images", dir); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map(async (f) => (await print(path.join(src, f), width, quality)).toFile(path.join(out, f.replace("png", "webp")))));
}
const frames = files.map((f) => parseInt(f, 10));
// Empreinte des images : les navigateurs gardent celles d'un film en mémoire, et seulement celles-là.
const v = files.reduce((h, f) => h.update(readFileSync(path.join("public/images/film", f.replace("png", "webp")))), createHash("sha1")).digest("hex").slice(0, 8);
writeFileSync("src/components/site/film.json", JSON.stringify({ total: frames.at(-1)! + 1, step: Number(step), v, frames }) + "\n");
console.log(files.length, "vues");
