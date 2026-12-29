// Génère les textures d'étiquettes (public/labels/*.png) avec la police de la marque.
// Usage : node studio/labels.mjs   (nécessite playwright/chromium)
import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const font = readFileSync(new URL("../node_modules/@fontsource-variable/ysabeau/files/ysabeau-latin-wght-normal.woff2", import.meta.url)).toString("base64");
export const cities = [
  ["paris", "001", "PARIS", "23:18", "#a98549"], ["london", "002", "LONDON", "21:16", "#b99f6f"],
  ["rome", "003", "ROME", "10:36", "#6d7443"], ["tokyo", "004", "TOKYO", "09:24", "#c98f92"],
  ["mexico", "005", "MEXICO", "19:08", "#bf5a33"], ["new-york", "006", "NEW YORK", "15:42", "#6b655c"],
];
const out = new URL("../public/labels/", import.meta.url).pathname; mkdirSync(out, { recursive: true });
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1300, height: 1000 } });
for (const [slug, ref, name, time, accent] of cities) {
  const [h, m] = time.split(":").map(Number); const x = 130 + ((h + m / 60) / 24) * 1040;
  await p.setContent(`<style>@font-face{font-family:Y;src:url(data:font/woff2;base64,${font});font-weight:1 1000}
  *{margin:0}body{width:1300px;height:1000px;background:#f7f1e4;color:#15130f;font-family:Y;position:relative;overflow:hidden}
  div{position:absolute;left:0;width:1300px;text-align:center;line-height:1}</style>
  <div style="top:105px;font-size:62px;letter-spacing:.36em;text-indent:.36em;font-weight:480">MAISON ATLAS</div>
  <div style="top:265px;font-size:290px;font-weight:200;letter-spacing:.03em;font-variant-numeric:lining-nums">${ref}</div>
  <div style="top:656px;left:130px;width:1040px;height:3px;background:#15130f"></div>
  <div style="top:628px;left:${x - 4}px;width:9px;height:59px;background:${accent}"></div>
  <div style="top:765px;font-size:118px;letter-spacing:.2em;text-indent:.2em;font-weight:400">${name}</div>`);
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
  await p.screenshot({ path: out + slug + ".png" });
}
await b.close();
