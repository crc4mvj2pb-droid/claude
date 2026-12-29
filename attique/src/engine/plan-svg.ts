/** Dessin du plan 2D depuis le modèle (export SVG, images du site, jeux de test de l'analyse). */
import { area, bounds, centroid, footprint, openRing, ringPoly, safeDiff, safeUnion, wallFrame, wallQuad } from "./geom2d";
import type { BuildingModel, Pt } from "./schema";

export type PlanStyle = { bg: string; ink: string; line: string; text: boolean; dims: boolean; scale: number; margin: number };
export const PAPER: PlanStyle = { bg: "#FFFFFF", ink: "#10181F", line: "#3C4A55", text: true, dims: true, scale: 60, margin: 1.6 };
export const CYANOTYPE: PlanStyle = { ...PAPER, bg: "#01385C", ink: "#EAF3F8", line: "#A9CBE0" };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function planSvg(model: BuildingModel, li: number, style: PlanStyle = PAPER, frame?: { x: number; y: number; w: number; h: number }) {
  const level = model.levels[li], k = style.scale;
  const b = bounds(level.walls.flatMap((w) => wallQuad(w, level.walls)));
  const v = frame ?? { x: b.x0 - style.margin, y: b.y0 - style.margin, w: b.w + 2 * style.margin, h: b.h + 2 * style.margin };
  const X = (x: number) => ((x - v.x) * k).toFixed(1), Y = (y: number) => ((y - v.y) * k).toFixed(1);
  const path = (rings: Pt[][]) => rings.map((r) => "M" + r.map((p) => `${X(p[0])} ${Y(p[1])}`).join("L") + "Z").join("");
  const thin = `stroke="${style.line}" stroke-width="${(k * 0.02).toFixed(2)}" fill="none"`;
  const out: string[] = [`<rect width="100%" height="100%" fill="${style.bg}"/>`];
  if (li === 0) for (const vl of model.volumes) if (vl.layer === "site" && vl.height < 0.3) out.push(`<path d="${path([vl.polygon])}" ${thin} opacity=".7"/>`);
  if (li === 0 && model.site.pool) {
    const p = model.site.pool;
    out.push(`<path d="${path([[[p.x, p.y], [p.x + p.w, p.y], [p.x + p.w, p.y + p.d], [p.x, p.y + p.d]]])}" ${thin}/>`);
  }
  const cuts = level.walls.flatMap((w) => w.openings.map((o) => {
    const { u, n } = wallFrame(w), h = w.thickness / 2 + 0.02;
    const q = (t: number, s: number): Pt => [w.a[0] + u[0] * t + n[0] * s, w.a[1] + u[1] * t + n[1] * s];
    return ringPoly([q(o.offset - o.width / 2, h), q(o.offset + o.width / 2, h), q(o.offset + o.width / 2, -h), q(o.offset - o.width / 2, -h)]);
  }));
  const walls = safeDiff(safeUnion(level.walls.map((w) => ringPoly(wallQuad(w, level.walls)))), cuts);
  out.push(`<path d="${walls.map((p) => path(p.map(openRing))).join("")}" fill="${style.ink}" fill-rule="evenodd"/>`);
  for (const w of level.walls) {
    const { u, n } = wallFrame(w), t = w.thickness / 2;
    const q = (a: number, s: number): Pt => [w.a[0] + u[0] * a + n[0] * s, w.a[1] + u[1] * a + n[1] * s];
    const L = (a: Pt, c: Pt) => `<path d="M${X(a[0])} ${Y(a[1])}L${X(c[0])} ${Y(c[1])}" ${thin}/>`;
    for (const o of w.openings) {
      const a = o.offset - o.width / 2, c = o.offset + o.width / 2;
      if (o.kind === "window" || o.kind === "bay") out.push(L(q(a, t), q(c, t)), L(q(a, -t), q(c, -t)), L(q(a, 0), q(c, 0)));
      else if (o.kind === "garage") out.push(L(q(a, 0), q(c, 0)));
      else if (o.kind !== "passage") {
        const e = q(a, -t - o.width), f = q(c, -t), g = q(a, -t), R = (o.width * k).toFixed(1);
        const sweep = u[0] * n[1] - u[1] * n[0] > 0 ? 1 : 0;
        out.push(L(g, e), `<path d="M${X(e[0])} ${Y(e[1])}A${R} ${R} 0 0 ${sweep} ${X(f[0])} ${Y(f[1])}" ${thin}/>`);
      }
    }
  }
  const font = `font-family="Archivo, Helvetica, Arial, sans-serif" fill="${style.ink}" text-anchor="middle"`;
  if (style.text) for (const r of level.rooms) {
    const c = centroid(r.polygon);
    out.push(`<text x="${X(c[0])}" y="${Y(c[1])}" ${font} font-size="${(k * 0.27).toFixed(1)}">${esc(r.name)}</text>`,
      `<text x="${X(c[0])}" y="${(Number(Y(c[1])) + k * 0.33).toFixed(1)}" ${font} font-size="${(k * 0.21).toFixed(1)}" opacity=".75">${area(r.polygon).toFixed(1).replace(".", ",")} m²</text>`);
  }
  if (style.dims && footprint(level.walls).length) {
    const y = b.y0 - 0.8, x = b.x0 - 0.8, tick = 0.12;
    const D = (x0: number, y0: number, x1: number, y1: number) => `<path d="M${X(x0)} ${Y(y0)}L${X(x1)} ${Y(y1)}" ${thin}/>`;
    out.push(D(b.x0, y, b.x1, y), D(b.x0 - tick, y + tick, b.x0 + tick, y - tick), D(b.x1 - tick, y + tick, b.x1 + tick, y - tick),
      D(x, b.y0, x, b.y1), D(x - tick, b.y0 + tick, x + tick, b.y0 - tick), D(x - tick, b.y1 + tick, x + tick, b.y1 - tick),
      `<text x="${X((b.x0 + b.x1) / 2)}" y="${Y(y - 0.18)}" ${font} font-size="${(k * 0.24).toFixed(1)}">${b.w.toFixed(2).replace(".", ",")}</text>`,
      `<text transform="translate(${X(x - 0.18)} ${Y((b.y0 + b.y1) / 2)}) rotate(-90)" ${font} font-size="${(k * 0.24).toFixed(1)}">${b.h.toFixed(2).replace(".", ",")}</text>`);
  }
  const W = Math.round(v.w * k), H = Math.round(v.h * k);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${out.join("")}</svg>`, width: W, height: H, view: v };
}
