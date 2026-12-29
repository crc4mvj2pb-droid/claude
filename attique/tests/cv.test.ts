/** Aller-retour : un modèle connu est dessiné en plan, puis relu par l'analyse. */
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { readPlan, PlanReadError } from "@/engine/cv";
import { area, bounds, footprint, openRing } from "@/engine/geom2d";
import { CYANOTYPE, PAPER, planSvg, type PlanStyle } from "@/engine/plan-svg";
import { sample } from "@/engine/samples";
import type { Level } from "@/engine/schema";

async function read(slug: string, li: number, style: PlanStyle = PAPER, widthMeters?: number) {
  const m = sample(slug)!.model, plan = planSvg(m, li, style);
  const { data, info } = await sharp(Buffer.from(plan.svg)).flatten({ background: "#fff" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { truth: m.levels[li], got: readPlan({ data, width: info.width, height: info.height }, { widthMeters }) };
}
const surface = (l: Level) => footprint(l.walls).reduce((s, p) => s + area(openRing(p[0])), 0);
const count = (l: Level, ...k: string[]) => l.walls.flatMap((w) => w.openings).filter((o) => k.includes(o.kind)).length;

describe.each([["horizon", 0], ["horizon", 1], ["longere", 0], ["provence", 0], ["grange", 0], ["patio", 0], ["residence", 1]] as [string, number][])("lecture de %s niveau %i", (slug, li) => {
  it("retrouve emprise, pièces et ouvertures", async () => {
    const w = bounds(footprint(sample(slug)!.model.levels[li].walls).flatMap((p) => openRing(p[0]))).w;
    const { truth, got } = await read(slug, li, PAPER, w);
    const t = { s: surface(truth), rooms: truth.rooms.length, win: count(truth, "window", "bay"), doors: count(truth, "door", "entrance", "passage") };
    const g = { s: surface(got.level), rooms: got.level.rooms.length, win: count(got.level, "window", "bay"), doors: count(got.level, "door", "entrance", "passage", "garage") };
    console.log(slug, li, JSON.stringify({ t, g }));
    expect(Math.abs(g.s - t.s) / t.s).toBeLessThan(0.03);
    expect(Math.abs(g.rooms - t.rooms)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.win - t.win)).toBeLessThanOrEqual(1);
    expect(Math.abs(g.doors - t.doors)).toBeLessThanOrEqual(1);
  });
});
it("lit un tirage bleu et estime l'échelle seule", async () => {
  const { truth, got } = await read("horizon", 0, CYANOTYPE);
  expect(Math.abs(surface(got.level) - surface(truth)) / surface(truth)).toBeLessThan(0.25);
});
it("refuse une image sans plan au lieu d'inventer un bâtiment", () => {
  const data = new Uint8Array(400 * 300).fill(255);
  for (let i = 0; i < 300; i += 40) for (let x = 40; x < 360; x++) data[i * 400 + x] = 0;
  expect(() => readPlan({ data, width: 400, height: 300 })).toThrow(PlanReadError);
});
it("lit des murs dessinés en double trait", async () => {
  const m = sample("patio")!.model, { svg, width, height } = planSvg(m, 0, { ...PAPER, text: false });
  const hollow = svg.replace(/fill="#10181F" fill-rule="evenodd"/, 'fill="#fff" stroke="#10181F" stroke-width="2" fill-rule="evenodd"');
  expect(hollow).not.toBe(svg);
  const data = await sharp(Buffer.from(hollow)).greyscale().raw().toBuffer();
  const got = readPlan({ data, width, height }, { widthMeters: 15.3 });
  expect(Math.abs(surface(got.level) - surface(m.levels[0])) / surface(m.levels[0])).toBeLessThan(0.05);
  expect(got.level.rooms.length).toBeGreaterThanOrEqual(3);
});
it("supporte une compression JPEG et une réduction", async () => {
  const m = sample("horizon")!.model, plan = planSvg(m, 0, PAPER);
  const jpg = await sharp(Buffer.from(plan.svg)).resize(900).jpeg({ quality: 55 }).toBuffer();
  const { data, info } = await sharp(jpg).greyscale().raw().toBuffer({ resolveWithObject: true });
  const got = readPlan({ data, width: info.width, height: info.height }, { widthMeters: 17.3 });
  expect(Math.abs(surface(got.level) - 160.9) / 160.9).toBeLessThan(0.05);
  expect(got.level.rooms.length).toBeGreaterThanOrEqual(5);
});
