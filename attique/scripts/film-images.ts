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
// Rythme : là où l'image bouge beaucoup d'une vue à l'autre, le défilement avance moins vite. 65 repères, du début à la fin.
const last = frames.at(-1)!, KNOTS = 64, small: Buffer[] = [];
for (const f of files) small.push(await sharp(path.join("public/images/film-s", f.replace("png", "webp"))).resize(160, 90).removeAlpha().raw().toBuffer());
const move = new Float64Array(last + 1);
for (let i = 1; i < files.length; i++) {
  let d = 0; for (let k = 0; k < small[i].length; k += 3) d += Math.abs(small[i][k + 1] - small[i - 1][k + 1]);
  const gap = frames[i] - frames[i - 1]; for (let k = frames[i - 1] + 1; k <= frames[i]; k++) move[k] = d / gap;
}
const soft = Array.from(move, (_, k) => { let s = 0, t = 0; for (let j = Math.max(1, k - 60); j <= Math.min(last, k + 60); j++) { const w = Math.exp(-(((j - k) / 24) ** 2)); s += move[j] * w; t += w; } return s / t; });
const mid = [...soft].sort((a, b) => a - b)[soft.length >> 1];
// Le plan qui prend vie garde plus de défilement que la visite (exposant 1,25 à mouvement égal).
const cost = soft.map((m, k) => (0.45 + 0.55 * Math.min(3, m / mid)) * Math.max(k / last, 0.02) ** (1 / 1.25 - 1)), sum = [0];
for (let k = 1; k <= last; k++) sum.push(sum[k - 1] + (cost[k] + cost[k - 1]) / 2);
const pace = Array.from({ length: KNOTS + 1 }, (_, i) => { const x = (sum[last] * i) / KNOTS, k = Math.max(1, sum.findIndex((s) => s >= x - 1e-9)); return i === 0 ? 0 : i === KNOTS ? last : +(k - 1 + (x - sum[k - 1]) / (sum[k] - sum[k - 1])).toFixed(1); });
writeFileSync("src/components/site/film.json", JSON.stringify({ total: last + 1, step: Number(step), v, pace, frames }) + "\n");
console.log(files.length, "vues");
