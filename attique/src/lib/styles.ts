import type { Finishes, Roof, Site } from "@/engine/schema";

export const STYLES: Record<string, { label: string; finishes: Finishes; roof: Roof; ground: Site["ground"] }> = {
  contemporain: { label: "Contemporain", roof: { type: "flat", pitch: 30, overhang: 0.35, parapet: 0.2 }, ground: "grass", finishes: { facade: "plaster-white", roof: "roof-gravel", joinery: "joinery-black", floor: "floor-oak", interior: "plaster-white", shutters: null } },
  traditionnel: { label: "Traditionnel", roof: { type: "gable", pitch: 40, overhang: 0.3, parapet: 0 }, ground: "grass", finishes: { facade: "stone", roof: "roof-slate", joinery: "joinery-white", floor: "floor-tile", interior: "plaster-white", shutters: "fabric-blue" } },
  mediterraneen: { label: "Méditerranéen", roof: { type: "hip", pitch: 18, overhang: 0.4, parapet: 0.1 }, ground: "gravel", finishes: { facade: "plaster-ochre", roof: "roof-clay", joinery: "joinery-oak", floor: "floor-tile", interior: "plaster-white", shutters: "joinery-sage" } },
  bois: { label: "Maison bois", roof: { type: "gable", pitch: 38, overhang: 0.2, parapet: 0 }, ground: "grass", finishes: { facade: "wood-larch", roof: "roof-zinc", joinery: "joinery-black", floor: "floor-oak", interior: "plaster-white", shutters: null } },
  urbain: { label: "Urbain", roof: { type: "flat", pitch: 25, overhang: 0, parapet: 0.4 }, ground: "grass", finishes: { facade: "brick-white", roof: "roof-green", joinery: "joinery-bronze", floor: "concrete", interior: "plaster-white", shutters: null } },
};
export type StyleId = keyof typeof STYLES;
