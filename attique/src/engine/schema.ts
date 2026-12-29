/**
 * Modèle architectural paramétrique : la source de vérité du produit.
 * Unités : mètres. Repère du plan : x vers la droite, y vers le bas (comme une image).
 * En 3D : x -> x, y -> z, altitude -> y.
 */
import { z } from "zod";

export const Pt = z.tuple([z.number().finite(), z.number().finite()]);
export type Pt = z.infer<typeof Pt>;

export const OPENING_KINDS = ["window", "bay", "door", "entrance", "garage", "passage"] as const;
export const Opening = z.object({
  id: z.string(),
  kind: z.enum(OPENING_KINDS),
  /** Distance entre l'extrémité `a` du mur et l'axe de l'ouverture. */
  offset: z.number().finite(),
  width: z.number().min(0.3).max(14),
  sill: z.number().min(0).max(4),
  height: z.number().min(0.3).max(8),
});
export type Opening = z.infer<typeof Opening>;

export const Wall = z.object({
  id: z.string(),
  a: Pt,
  b: Pt,
  thickness: z.number().min(0.04).max(1.2),
  /** Parement extérieur propre à ce mur (sinon celui du bâtiment). */
  facade: z.string().optional(),
  openings: z.array(Opening).max(60),
});
export type Wall = z.infer<typeof Wall>;

export const ROOM_TYPES = [
  "living", "kitchen", "dining", "bedroom", "bathroom", "wc", "office", "hall", "laundry", "garage", "storage", "other",
] as const;
export type RoomType = (typeof ROOM_TYPES)[number];
export const Room = z.object({
  id: z.string(),
  name: z.string().max(60),
  type: z.enum(ROOM_TYPES),
  polygon: z.array(Pt).min(3).max(200),
  floor: z.string().optional(),
});
export type Room = z.infer<typeof Room>;

export const Level = z.object({
  id: z.string(),
  name: z.string().max(60),
  height: z.number().min(1.8).max(9),
  walls: z.array(Wall).max(400),
  rooms: z.array(Room).max(120),
});
export type Level = z.infer<typeof Level>;

export const ROOF_TYPES = ["flat", "gable", "hip", "shed"] as const;
export const Roof = z.object({
  type: z.enum(ROOF_TYPES),
  pitch: z.number().min(3).max(65),
  overhang: z.number().min(0).max(3),
  parapet: z.number().min(0).max(1.5),
});
export type Roof = z.infer<typeof Roof>;

/** Prisme libre : auvent, terrasse, poteau, cheminée, muret… */
export const Volume = z.object({
  id: z.string(),
  name: z.string().max(60),
  polygon: z.array(Pt).min(3).max(100),
  z: z.number().min(-5).max(60),
  height: z.number().min(0.01).max(30),
  material: z.string(),
  /** `site` : visible aussi en vue coupée ; `roof` : masqué avec la toiture. */
  layer: z.enum(["site", "roof"]),
});
export type Volume = z.infer<typeof Volume>;

export const Finishes = z.object({
  facade: z.string(),
  roof: z.string(),
  joinery: z.string(),
  floor: z.string(),
  interior: z.string(),
  shutters: z.string().nullable(),
});
export type Finishes = z.infer<typeof Finishes>;

export const Site = z.object({
  ground: z.string(),
  pool: z.object({ x: z.number(), y: z.number(), w: z.number().min(1).max(40), d: z.number().min(1).max(40) }).nullable(),
  trees: z.array(z.object({ x: z.number(), y: z.number(), h: z.number().min(1).max(20), kind: z.enum(["round", "birch", "pine"]) })).max(40),
});
export type Site = z.infer<typeof Site>;

/** Relie une image source au repère du modèle : mètres = pixels * scale + origin. */
export const PlanRef = z.object({
  assetId: z.string(),
  levelId: z.string(),
  width: z.number(),
  height: z.number(),
  scale: z.number().positive(),
  origin: Pt,
});
export type PlanRef = z.infer<typeof PlanRef>;

export const BuildingModel = z.object({
  version: z.literal(1),
  name: z.string().max(120),
  levels: z.array(Level).min(1).max(12),
  roof: Roof,
  finishes: Finishes,
  volumes: z.array(Volume).max(200),
  site: Site,
  sources: z.array(PlanRef).max(12),
  /** Ce que l'analyse a dû supposer. Toujours montré à l'utilisateur. */
  assumptions: z.array(z.string().max(400)).max(30),
});
export type BuildingModel = z.infer<typeof BuildingModel>;

export const SLAB = 0.3;

export function levelElevation(model: BuildingModel, index: number) {
  let z = 0;
  for (let i = 0; i < index; i++) z += model.levels[i].height + SLAB;
  return z;
}

let counter = 0;
export function uid(prefix: string) {
  counter = (counter + 1) % 1e6;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}
