/**
 * Convertit pour le site les vues produites par film-tween.py :
 *   npx tsx scripts/film-images.ts <dossier des vues> <vues par image calculée = 12>
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
const [src, step = "12"] = process.argv.slice(2), files = readdirSync(src).filter((f) => /^\d{4}\.png$/.test(f)).sort();
sharp.concurrency(1);
for (const [dir, width, quality] of [["film", 1280, 70], ["film-s", 860, 60]] as const) {
  const out = path.join("public/images", dir); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map((f) => sharp(path.join(src, f)).resize(width).webp({ quality, effort: 4 }).toFile(path.join(out, f.replace("png", "webp")))));
}
const frames = files.map((f) => parseInt(f, 10));
writeFileSync("src/components/site/film.json", JSON.stringify({ total: frames.at(-1)! + 1, step: Number(step), frames }) + "\n");
console.log(files.length, "vues");
