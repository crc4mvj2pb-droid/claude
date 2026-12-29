/** Convertit le film pour le site : npx tsx scripts/film-images.ts <images paysage> [images portrait] */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
const [wide, tall] = process.argv.slice(2), out = "public/images", TOTAL = 170;
const list = (d?: string) => (d && existsSync(d) ? readdirSync(d).filter((f) => /^\d{3}\.png$/.test(f)).sort() : []);
const write = async (src: string, files: string[], dir: string, width: number, quality: number) => {
  rmSync(path.join(out, dir), { recursive: true, force: true }); if (!files.length) return;
  mkdirSync(path.join(out, dir), { recursive: true });
  for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map((f) => sharp(path.join(src, f)).resize(width).webp({ quality, effort: 5 }).toFile(path.join(out, dir, f.replace("png", "webp")))));
};
const w = list(wide), t = list(tall), nums = (l: string[]) => l.map((f) => parseInt(f, 10));
await write(wide, w, "film", 1280, 74); await write(wide, w, "film-s", 860, 64); await write(tall, t, "film-p", 640, 70);
writeFileSync("src/components/site/film.json", JSON.stringify({ total: TOTAL, cut: 26, frames: nums(w), portrait: nums(t) }) + "\n");
console.log(w.length, "paysage,", t.length, "portrait");
