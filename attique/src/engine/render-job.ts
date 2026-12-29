/** Prépare une demande de rendu pour le worker Cycles (worker/render.py). */
import { bounds, largestRect } from "./geom2d";
import { MATERIALS } from "./materials";
import { siteCenter } from "./build";
import { levelElevation, type BuildingModel } from "./schema";

export type CameraJob = { pos: [number, number, number]; target: [number, number, number]; lens?: number; level?: boolean; ortho?: number };
export type SunJob = { elevation: number; azimuth: number; strength?: number; clouds?: number; cloudColor?: number[]; disc?: number; haze?: number; ozone?: number };

export const roomLights = (model: BuildingModel, k = 1) => model.levels.flatMap((l, i) => l.rooms.flatMap((r) => {
  const q = largestRect(r.polygon);
  if (!q) return [];
  return [{ pos: [q.x + q.w / 2, levelElevation(model, i) + l.height - 0.06, q.y + q.h / 2], w: q.w * 0.55, d: q.h * 0.55, power: Math.min(260, 9 * q.w * q.h) * k }];
}));

/** Heure solaire (6 à 22) -> position du soleil et réglages de prise de vue. */
export function daylight(hour: number): { sun: SunJob; exposure: number; lights: number } {
  const t = (hour - 13.5) / 7.5;
  const elevation = Math.max(-4, 56 * Math.cos((t * Math.PI) / 2) - (Math.abs(t) > 1 ? (Math.abs(t) - 1) * 60 : 0));
  const azimuth = 180 + t * 105;
  const low = 1 - Math.min(1, Math.max(0, (elevation + 2) / 14));
  return { sun: { elevation, azimuth, clouds: 0.35, disc: 0.6, cloudColor: [0.25 + low, 0.25 + low * 0.7, 0.25 + low * 0.55].map((c) => c * (1 - low * 0.8)) }, exposure: -4.2 + low * 5, lights: low > 0.3 ? low : 0 };
}

export function heroCamera(model: BuildingModel): CameraJob {
  const c = siteCenter(model), d = Math.max(c.w, c.height * 2.2) * 1.35 + c.d / 2;
  return { pos: [c.x - d * 0.42, 1.7, c.y + d], target: [c.x, c.height * 0.5, c.y], lens: 28 };
}

export const materialTable = () => Object.fromEntries(MATERIALS.map((m) => [m.id, { color: m.color, rough: m.rough, metal: m.metal ?? 0, texture: m.texture }]));
export const siteBounds = (model: BuildingModel) => bounds(model.levels.flatMap((l) => l.walls.flatMap((w) => [w.a, w.b])));
