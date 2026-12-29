/**
 * Convertit le film pour le site : npx tsx scripts/film-images.ts <dossier des images>
 * Les images intermédiaires sont estimées par compensation de mouvement (ffmpeg) : deux images affichées par image calculée,
 * y compris quand seule une image sur deux est encore rendue.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
const TOTAL = 188, CUT = 44, STEP = 2, src = process.argv[2], out = "public/images", tmp = mkdtempSync(path.join(os.tmpdir(), "film-"));
const have = new Set(readdirSync(src).filter((f) => /^\d{3}\.png$/.test(f)).map((f) => parseInt(f, 10))), png = (n: number, d = src) => path.join(d, `${String(n).padStart(3, "0")}.png`);
const all = path.join(tmp, "all"); mkdirSync(all);
for (const [a, b] of [[0, CUT], [CUT, TOTAL]]) {
  // Suites régulières d'images disponibles : pas de 1 si possible, sinon de 2.
  for (let f = a; f < b;) {
    if (!have.has(f)) { f++; continue; }
    const pas = have.has(f + 1) && f + 1 < b ? 1 : 2, run = [f]; while (have.has(run.at(-1)! + pas) && run.at(-1)! + pas < b && (pas === 1 || !have.has(run.at(-1)! + 1))) run.push(run.at(-1)! + pas);
    const m = pas * STEP;
    if (run.length > 2) {
      const d = mkdtempSync(path.join(tmp, "s-")), o = path.join(d, "o"); mkdirSync(o);
      [...run, run.at(-1)!, run.at(-1)!].forEach((n, i) => copyFileSync(png(n), png(i, d)));
      execFileSync("ffmpeg", ["-v", "error", "-framerate", "10", "-i", path.join(d, "%03d.png"), "-vf", `minterpolate=fps=${10 * m}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:me=epzs:vsbmc=1:scd=none`, "-start_number", "0", path.join(o, "%03d.png")]);
      for (let i = 0; i <= (run.length - 1) * m; i++) if (existsSync(png(i, o))) copyFileSync(png(i, o), png(f * STEP + i, all));
    }
    for (const n of run) copyFileSync(png(n), png(n * STEP, all));
    f = run.at(-1)! + (run.length > 1 ? 0 : 1); if (run.length > 1 && !have.has(f + 1) && !have.has(f + 2)) f++; else if (run.length > 1 && f + 1 >= b) f++;
  }
}
// Images intermédiaires réellement calculées (150_5.png) : elles remplacent l'estimation.
for (const f of readdirSync(src).filter((q) => /^\d{3}_5\.png$/.test(q))) copyFileSync(path.join(src, f), png(parseInt(f, 10) * STEP + 1, all));
const files = readdirSync(all).sort();
for (const [dir, width, quality] of [["film", 1280, 72], ["film-s", 860, 62]] as const) {
  rmSync(path.join(out, dir), { recursive: true, force: true }); mkdirSync(path.join(out, dir), { recursive: true });
  for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map((f) => sharp(path.join(all, f)).resize(width).webp({ quality, effort: 4 }).toFile(path.join(out, dir, f.replace("png", "webp")))));
}
writeFileSync("src/components/site/film.json", JSON.stringify({ total: (TOTAL - 1) * STEP + 1, cut: CUT * STEP, step: STEP, frames: files.map((f) => parseInt(f, 10)) }) + "\n");
rmSync(tmp, { recursive: true, force: true });
console.log(have.size, "images calculées,", files.length, "affichées");
