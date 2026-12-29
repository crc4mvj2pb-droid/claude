import "server-only";
import sharp from "sharp";
import { PlanReadError, readPlan, type CvResult } from "../../engine/cv";
import type { BuildingModel, Level, PlanRef, Pt } from "../../engine/schema";
import type { ProjectInput } from "../db/schema";
import { env } from "../env";
import { AnalysisError, assemble } from "./assemble";
import { fitForVision, visionSurvey, type VisionPage } from "./vision";

export type PageData = ProjectInput["pages"][number] & { data: Buffer };
export type Stage = "prepare" | "read" | "interpret" | "build" | "check";

/** Analyse complète. `onStage` reflète les étapes réellement en cours, sans progression simulée. */
export async function analyze(name: string, input: ProjectInput, pages: PageData[], onStage: (s: Stage) => Promise<void>): Promise<{ model: BuildingModel; engine: "geometry" | "vision" }> {
  await onStage("prepare");
  const prepared = await Promise.all(pages.map(async (p) => {
    const base = sharp(p.data, { limitInputPixels: 80e6 }).rotate().flatten({ background: "#ffffff" });
    const { info } = await base.clone().toBuffer({ resolveWithObject: true });
    const [w, h] = fitForVision(info.width, info.height);
    const img = base.resize(w, h, { fit: "fill" });
    return { ...p, width: w, height: h, png: await img.clone().png().toBuffer(), gray: await img.clone().greyscale().raw().toBuffer() };
  }));
  const plans = prepared.filter((p) => p.role === "level").sort((a, b) => a.level - b.level);

  await onStage("read");
  const read: { page: (typeof plans)[number]; r: CvResult }[] = [];
  let failure: string | null = null;
  for (const page of plans) {
    try {
      const first = read[0];
      // Même format de page : les étages partagent l'échelle du premier plan lu.
      const same = first && first.page.width === page.width && first.page.height === page.height;
      const levelName = page.level === 0 ? "Rez-de-chaussée" : `Étage ${page.level}`;
      let r = readPlan({ data: page.gray, width: page.width, height: page.height }, { widthMeters: first ? undefined : input.widthMeters, levelId: `n${page.level}`, name: levelName });
      if (same) r = rescale(r, first.r.scale);
      read.push({ page, r });
    } catch (e) {
      if (!(e instanceof PlanReadError)) throw e;
      failure ??= e.message;
    }
  }

  if (env.vision) {
    await onStage("interpret");
    const vp: VisionPage[] = [...plans, ...prepared.filter((p) => p.role === "view")].map(({ assetId, png, width, height, role, level }) => ({ assetId, png, width, height, role, level }));
    const g = read[0] && read[0].page === plans[0] && read[0].r.confidence > 0.6 ? geometryHint(read[0].r) : undefined;
    const v = await visionSurvey(vp, { widthMeters: input.widthMeters, geometry: g });
    await onStage("build");
    const model = assemble({ name, levels: v.levels, style: input.style, roof: input.roof ?? v.roof, pitch: v.pitch, sources: v.sources, assumptions: v.assumptions, finishes: v.finishes });
    await onStage("check");
    return { model, engine: "vision" };
  }

  if (!plans.length) throw new AnalysisError("Les croquis, façades et photos demandent le moteur de vision, qui n'est pas activé sur cette installation. Importez un plan vu de dessus, ou partez d'un modèle de la galerie.");
  if (!read.length) throw new AnalysisError(failure!);
  await onStage("build");
  const notes = [...new Set(read.flatMap(({ r }) => r.notes))];
  if (read.length < plans.length) notes.unshift(`${plans.length - read.length} page(s) illisible(s) ont été ignorées.`);
  const base = read[0], levels: Level[] = [], sources: PlanRef[] = [];
  for (const { page, r } of read) {
    // Superposition : même cadrage de page, sinon alignement sur l'angle haut gauche.
    const same = page.width === base.page.width && page.height === base.page.height;
    const o: Pt = same ? [base.r.origin[0] - r.origin[0], base.r.origin[1] - r.origin[1]] : [0, 0];
    if (!same) notes.push(`${r.level.name} : cadrage différent du rez-de-chaussée, l'étage a été aligné sur l'angle haut gauche.`);
    const mv = (p: Pt): Pt => [p[0] + o[0], p[1] + o[1]];
    levels.push({ ...r.level, walls: r.level.walls.map((w) => ({ ...w, a: mv(w.a), b: mv(w.b) })), rooms: r.level.rooms.map((q) => ({ ...q, polygon: q.polygon.map(mv) })) });
    sources.push({ assetId: page.assetId, levelId: r.level.id, width: page.width, height: page.height, scale: r.scale, origin: mv(r.origin) });
  }
  notes.push("Hauteurs sous plafond (2,70 m), allèges et toiture ne figurent pas sur un plan : valeurs courantes, à ajuster.");
  const model = assemble({ name, levels, style: input.style, roof: input.roof, sources, assumptions: notes });
  await onStage("check");
  return { model, engine: "geometry" };
}

function rescale(r: CvResult, scale: number): CvResult {
  const k = scale / r.scale, s = (p: Pt): Pt => [p[0] * k, p[1] * k];
  return {
    ...r, scale, origin: s(r.origin), notes: r.notes.filter((n) => !n.startsWith("Échelle")),
    level: { ...r.level, rooms: r.level.rooms.map((q) => ({ ...q, polygon: q.polygon.map(s) })), walls: r.level.walls.map((w) => ({ ...w, a: s(w.a), b: s(w.b), thickness: w.thickness * k, openings: w.openings.map((o) => ({ ...o, offset: o.offset * k, width: o.width * k })) })) },
  };
}
function geometryHint(r: CvResult) {
  const px = (p: Pt) => [Math.round((p[0] - r.origin[0]) / r.scale), Math.round((p[1] - r.origin[1]) / r.scale)];
  return r.level.walls.slice(0, 80).map((w) => `(${px(w.a)}) -> (${px(w.b)}), épaisseur ${Math.round(w.thickness / r.scale)}`).join("\n");
}
