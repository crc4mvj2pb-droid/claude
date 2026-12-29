/** Projets de démonstration : modèles complets, passés par le même moteur que ceux des utilisateurs. */
import type { BuildingModel, Finishes, Level, Opening, Pt, Room, RoomType, Roof, Site, Volume, Wall } from "./schema";

type O = [Opening["kind"], number, number, number?, number?];
const DEF: Record<Opening["kind"], [number, number]> = { window: [0.95, 1.25], bay: [0, 2.35], door: [0, 2.08], entrance: [0, 2.25], garage: [0, 2.2], passage: [0, 2.4] };

/** Petit langage : W(x0,y0,x1,y1,[[type, position, largeur, allège?, hauteur?]], {t, f}) */
function lvl(id: string, name: string, height: number, walls: [number, number, number, number, O[]?, { t?: number; f?: string }?][], rooms: [string, RoomType, ...number[]][]): Level {
  return {
    id, name, height,
    walls: walls.map(([x0, y0, x1, y1, os = [], o = {}], i): Wall => ({
      id: `${id}w${i}`, a: [x0, y0], b: [x1, y1], thickness: o.t ?? 0.3, ...(o.f ? { facade: o.f } : {}),
      openings: os.map(([kind, offset, width, sill, h], k) => ({ id: `${id}w${i}o${k}`, kind, offset, width, sill: sill ?? DEF[kind][0], height: h ?? DEF[kind][1] })),
    })),
    rooms: rooms.map(([n, type, ...c], i): Room => ({
      id: `${id}r${i}`, name: n, type,
      polygon: c.length === 4 ? rect(c[0], c[1], c[2], c[3]) : Array.from({ length: c.length / 2 }, (_, k) => [c[k * 2], c[k * 2 + 1]] as Pt),
    })),
  };
}
/** Rectangle par ses coins opposés. */
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const vol = (id: string, name: string, p: Pt[], z: number, height: number, material: string, layer: Volume["layer"] = "site"): Volume => ({ id, name, polygon: p, z, height, material, layer });
const I = { t: 0.12 };

function model(name: string, levels: Level[], roof: Roof, finishes: Finishes, volumes: Volume[], site: Site): BuildingModel {
  return { version: 1, name, levels, roof, finishes, volumes, site, sources: [], assumptions: [] };
}

const horizon = model("Villa Horizon", [
  lvl("h0", "Rez-de-chaussée", 2.8, [
    [0, 0, 17, 0, [["entrance", 9.6, 1.5], ["window", 3, 2.4, 1.6, 0.7], ["window", 13.8, 1.2, 1.4, 0.9]]],
    [17, 0, 17, 9, [["window", 2, 1.2], ["window", 6.6, 2]]],
    [17, 9, 0, 9, [["bay", 2.2, 2.6], ["bay", 7.6, 5.2], ["bay", 13.6, 4.6]]],
    [0, 9, 0, 0, [["bay", 2.6, 3.2], ["window", 7.4, 1.2]]],
    [6.5, 0, 6.5, 3.6, [["passage", 2.6, 1.2]], I],
    [6.5, 3.6, 12, 3.6, [["passage", 3.1, 2.2]], I],
    [12, 0, 12, 9, [["door", 2.9, 0.9]], I],
    [12, 4.2, 17, 4.2, [], I],
    [14.6, 0, 14.6, 4.2, [["door", 2.9, 0.8]], I],
    [12, 5.4, 14.6, 5.4, [], I], [14.6, 5.4, 14.6, 4.2, [], I],
  ], [
    ["Cuisine", "kitchen", 0.15, 0.15, 6.44, 3.6],
    ["Entrée", "hall", 6.56, 0.15, 11.94, 3.54],
    ["Séjour", "living", 0.15, 3.6, 6.5, 3.6, 6.5, 3.66, 11.94, 3.66, 11.94, 8.85, 0.15, 8.85],
    ["Buanderie", "laundry", 12.06, 0.15, 14.54, 4.14],
    ["Salle d'eau", "bathroom", 14.66, 0.15, 16.85, 4.14],
    ["Suite", "bedroom", 14.6, 4.26, 16.85, 4.26, 16.85, 8.85, 12.06, 8.85, 12.06, 5.46, 14.6, 5.46],
  ]),
  lvl("h1", "Étage", 2.7, [
    [4, -0.6, 15, -0.6, [["window", 3, 1.6, 1.2, 0.9], ["window", 8, 2.2, 1.2, 0.9]], { f: "wood-cedar" }],
    [15, -0.6, 15, 7.4, [["window", 4.2, 2.4, 0.4, 1.9]], { f: "wood-cedar" }],
    [15, 7.4, 4, 7.4, [["bay", 2.6, 3.4], ["bay", 8.2, 3.6]], { f: "wood-cedar" }],
    [4, 7.4, 4, -0.6, [["window", 2.6, 2.2, 0.4, 1.9]], { f: "wood-cedar" }],
    [9.6, -0.6, 9.6, 7.4, [["door", 3.6, 0.85]], I],
    [4, 3, 9.6, 3, [["door", 4.9, 0.85]], I],
    [9.6, 3, 15, 3, [["door", 1.8, 0.85]], I],
  ], [
    ["Palier", "office", 4.15, -0.45, 9.54, 2.94],
    ["Chambre 1", "bedroom", 4.15, 3.06, 9.54, 7.25],
    ["Bain", "bathroom", 9.66, -0.45, 14.85, 2.94],
    ["Chambre 2", "bedroom", 9.66, 3.06, 14.85, 7.25],
  ]),
], { type: "flat", pitch: 30, overhang: 0.5, parapet: 0.15 },
  { facade: "plaster-white", roof: "roof-gravel", joinery: "joinery-black", floor: "floor-oak", interior: "plaster-white", shutters: null },
  [
    vol("hv0", "Terrasse", rect(-1.2, 9.15, 17.4, 12.6), -0.12, 0.1, "deck"),
    vol("hv1", "Auvent", rect(-1, 9.1, 12.4, 12), 2.8, 0.22, "plaster-white", "roof"),
    vol("hv2", "Poteau", rect(-0.8, 11.6, -0.66, 11.74), -0.02, 2.82, "joinery-black"),
    vol("hv3", "Poteau", rect(5.6, 11.6, 5.74, 11.74), -0.02, 2.82, "joinery-black"),
    vol("hv4", "Poteau", rect(12.1, 11.6, 12.24, 11.74), -0.02, 2.82, "joinery-black"),
    vol("hv5", "Mur de pierre", rect(-3.4, -0.15, -0.15, 0.15), -0.12, 2.6, "stone"),
    vol("hv6", "Allée", rect(8.4, -6, 10.8, -0.75), -0.12, 0.06, "concrete"),
  ],
  { ground: "grass", pool: { x: 1.5, y: 14.2, w: 11, d: 4 }, trees: [
    { x: -6.5, y: 5, h: 8.5, kind: "round" }, { x: 21.5, y: 12.5, h: 6.5, kind: "birch" }, { x: 23, y: 9.2, h: 7.5, kind: "birch" },
    { x: -4, y: -5.5, h: 9, kind: "round" }, { x: 20, y: -5, h: 8, kind: "round" }, { x: 13.5, y: -8, h: 7, kind: "birch" },
  ] });

const longere = model("Longère de Bretagne", [
  lvl("l0", "Rez-de-chaussée", 2.6, [
    [0, 0, 16, 0, [["window", 2.2, 1.1, 0.95, 1.25], ["window", 6, 0.9], ["window", 12.8, 1.1]], { t: 0.45 }],
    [16, 0, 16, 6.8, [["window", 3.4, 1]], { t: 0.45 }],
    [16, 6.8, 0, 6.8, [["window", 2, 1.1], ["window", 4.8, 1.1], ["entrance", 7.4, 1.1], ["bay", 10.6, 2.4, 0, 2.15], ["window", 13.8, 1.1]], { t: 0.45 }],
    [0, 6.8, 0, 0, [], { t: 0.45 }],
    [7, 0, 7, 6.8, [["passage", 3.6, 1.2, 0, 2.1]], { t: 0.2 }],
    [10, 0, 10, 6.8, [["door", 4.6, 0.85]], I],
    [10, 3.4, 16, 3.4, [["door", 1.2, 0.85]], I],
  ], [
    ["Séjour", "living", 0.23, 0.23, 6.9, 6.57], ["Cuisine", "kitchen", 7.1, 0.23, 9.94, 6.57],
    ["Chambre", "bedroom", 10.06, 3.46, 15.77, 6.57], ["Salle de bains", "bathroom", 10.06, 0.23, 15.77, 3.34],
  ]),
], { type: "gable", pitch: 45, overhang: 0.22, parapet: 0 },
  { facade: "stone", roof: "roof-slate", joinery: "joinery-white", floor: "floor-tile", interior: "plaster-white", shutters: "fabric-blue" },
  [
    vol("lv0", "Cheminée ouest", rect(0.05, 3, 0.75, 3.8), 2.6, 4.3, "stone", "roof"),
    vol("lv1", "Cheminée est", rect(15.25, 3, 15.95, 3.8), 2.6, 4.3, "stone", "roof"),
    vol("lv2", "Seuil", rect(3, 7.1, 10.6, 10.2), -0.12, 0.08, "gravel"),
  ],
  { ground: "grass", pool: null, trees: [{ x: -5, y: 8, h: 8, kind: "round" }, { x: 20, y: 9, h: 6.5, kind: "round" }, { x: 5, y: -7, h: 9, kind: "round" }, { x: 17, y: -6, h: 8, kind: "round" }] });

const provence = model("Mas des Oliviers", [
  lvl("p0", "Rez-de-chaussée", 2.8, [
    [0, 0, 14, 0, [["window", 2.5, 1], ["entrance", 7, 1.2], ["window", 11.5, 1]], { t: 0.4 }],
    [14, 0, 14, 8, [["window", 4, 1.2]], { t: 0.4 }],
    [14, 8, 9, 8, [["bay", 2.5, 2.2]], { t: 0.4 }],
    [9, 8, 9, 12.5, [["window", 2.2, 1.1]], { t: 0.4 }],
    [9, 12.5, 0, 12.5, [["bay", 2.6, 2.2], ["bay", 6.4, 2.2]], { t: 0.4 }],
    [0, 12.5, 0, 0, [["window", 3, 1.1], ["window", 9.5, 1.1]], { t: 0.4 }],
    [0, 6, 9, 6, [["passage", 6.8, 1.8]], { t: 0.2 }], [9, 0, 9, 8, [["door", 4.8, 0.9]], { t: 0.2 }], [9, 4, 14, 4, [["door", 1.2, 0.85]], I],
  ], [
    ["Cuisine", "kitchen", 0.2, 0.2, 8.9, 5.9], ["Séjour", "living", 0.2, 6.1, 8.8, 12.3],
    ["Bain", "bathroom", 9.1, 0.2, 13.8, 3.94], ["Suite", "bedroom", 9.1, 4.06, 13.8, 7.8],
  ]),
  lvl("p1", "Étage", 2.6, [
    [0, 0, 9, 0, [["window", 2.5, 1], ["window", 6.5, 1]], { t: 0.4 }], [9, 0, 9, 8, [["window", 4, 1]], { t: 0.4 }],
    [9, 8, 0, 8, [["window", 2.5, 1.1, 0.4, 1.8], ["window", 6.5, 1.1, 0.4, 1.8]], { t: 0.4 }], [0, 8, 0, 0, [["window", 4, 1]], { t: 0.4 }],
    [4.5, 0, 4.5, 8, [["door", 4.4, 0.85]], I],
  ], [["Chambre 1", "bedroom", 0.2, 0.2, 4.44, 7.8], ["Chambre 2", "bedroom", 4.56, 0.2, 8.8, 7.8]]),
], { type: "hip", pitch: 19, overhang: 0.4, parapet: 0.1 },
  { facade: "plaster-ochre", roof: "roof-clay", joinery: "joinery-oak", floor: "floor-tile", interior: "plaster-white", shutters: "joinery-sage" },
  [vol("pv0", "Terrasse", rect(0, 12.7, 13.5, 16.5), -0.12, 0.1, "stone"), vol("pv1", "Terrasse est", rect(9.2, 8.2, 13.5, 12.7), -0.12, 0.1, "stone")],
  { ground: "gravel", pool: { x: 15.8, y: 11, w: 4, d: 9 }, trees: [{ x: -4, y: 14, h: 5.5, kind: "round" }, { x: 11.5, y: 18.5, h: 4.8, kind: "round" }, { x: 19, y: 3, h: 8.5, kind: "pine" }, { x: 21, y: 5.5, h: 9.5, kind: "pine" }, { x: -5, y: 2, h: 9, kind: "pine" }] });

const barn = model("Grange noire", [
  lvl("b0", "Rez-de-chaussée", 2.7, [
    [0, 0, 13, 0, [["entrance", 6.5, 1.4], ["window", 2.5, 1.8, 1.3, 0.8], ["window", 10.8, 1.2]]],
    [13, 0, 13, 7, [["window", 3.5, 1.4]]],
    [13, 7, 0, 7, [["bay", 2, 2.2], ["bay", 8.6, 5.6]]],
    [0, 7, 0, 0, [["bay", 3.5, 4.8]]],
    [8.4, 0, 8.4, 7, [["door", 3, 0.9]], I], [8.4, 3.2, 13, 3.2, [["door", 1, 0.85]], I],
  ], [["Séjour", "living", 0.15, 0.15, 8.34, 6.85], ["Bain", "bathroom", 8.46, 0.15, 12.85, 3.14], ["Chambre", "bedroom", 8.46, 3.26, 12.85, 6.85]]),
], { type: "gable", pitch: 42, overhang: 0.05, parapet: 0 },
  { facade: "wood-burnt", roof: "roof-zinc", joinery: "joinery-black", floor: "concrete", interior: "wood-larch", shutters: null },
  [vol("bv0", "Ponton", rect(-3.2, -0.15, -0.16, 10), -0.1, 0.14, "deck"), vol("bv1", "Ponton sud", rect(-0.16, 7.16, 13, 10), -0.1, 0.14, "deck"), vol("bv2", "Conduit", rect(5.2, 2.2, 5.45, 2.45), 2.7, 3.6, "joinery-black", "roof")],
  { ground: "grass", pool: null, trees: [{ x: -7, y: -3, h: 10, kind: "pine" }, { x: -9, y: 1, h: 11, kind: "pine" }, { x: 16, y: -4, h: 9.5, kind: "pine" }, { x: 19, y: 1, h: 11, kind: "pine" }, { x: 6, y: -8, h: 10.5, kind: "pine" }, { x: 1, y: -7, h: 7, kind: "birch" }] });

const flats = (i: number): Level => lvl(`i${i}`, i ? `Étage ${i}` : "Rez-de-chaussée", 2.6, [
  [0, 0, 20, 0, [["window", 2.6, 1.4], ["window", 6.4, 1.4], i ? ["window", 10, 1.2, 0.3, 2] : ["entrance", 10, 1.8], ["window", 13.6, 1.4], ["window", 17.4, 1.4]]],
  [20, 0, 20, 11, [["window", 2.6, 1.3], ["window", 8, 1.6]]],
  [20, 11, 0, 11, [["bay", 2.7, 3], ["bay", 7, 2.4], ["bay", 13, 2.4], ["bay", 17.3, 3]]],
  [0, 11, 0, 0, [["window", 3, 1.6], ["window", 8.4, 1.3]]],
  [8.6, 0, 8.6, 5, [["door", 4.2, 0.9]], { t: 0.18 }], [11.4, 0, 11.4, 5, [["door", 4.2, 0.9]], { t: 0.18 }], [8.6, 5, 11.4, 5, [], { t: 0.18 }], [10, 5, 10, 11, [], { t: 0.18 }],
  [0, 5, 8.6, 5, [["passage", 7, 1.1]], I], [11.4, 5, 20, 5, [["passage", 1.6, 1.1]], I],
  [4.4, 0, 4.4, 5, [["door", 4.3, 0.8]], I], [15.6, 0, 15.6, 5, [["door", 4.3, 0.8]], I],
], [
  ["Chambre", "bedroom", 0.15, 0.15, 4.34, 4.94], ["Bain", "bathroom", 4.46, 0.15, 8.51, 4.94], ["Palier", "hall", 8.69, 0.15, 11.31, 4.91],
  ["Bain", "bathroom", 11.49, 0.15, 15.54, 4.94], ["Chambre", "bedroom", 15.66, 0.15, 19.85, 4.94],
  ["Séjour", "living", 0.15, 5.06, 9.91, 10.85], ["Séjour", "living", 10.09, 5.06, 19.85, 10.85],
]);
const balcony = (i: number) => {
  const z = i * 2.9 - 0.2;
  return [
    vol(`iv${i}`, `Balcon ${i}`, rect(0.6, 11.15, 19.4, 12.9), z, 0.2, "concrete"),
    vol(`ir${i}`, `Garde-corps ${i}`, rect(0.6, 12.84, 19.4, 12.88), z + 0.2, 1.02, "glass"),
    vol(`il${i}`, `Séparatif ${i}`, rect(9.94, 11.15, 10.06, 12.84), z + 0.2, 2.6, "wood-larch"),
  ];
};
const residence = model("Résidence Quai Nord", [0, 1, 2, 3].map(flats), { type: "flat", pitch: 25, overhang: 0.05, parapet: 0.6 },
  { facade: "brick-white", roof: "roof-green", joinery: "joinery-bronze", floor: "floor-oak", interior: "plaster-white", shutters: null },
  [...[1, 2, 3].flatMap(balcony), vol("ip", "Parvis", rect(-1, 11.15, 21, 14), -0.12, 0.08, "concrete")],
  { ground: "grass", pool: null, trees: [{ x: -5, y: 14, h: 8, kind: "birch" }, { x: 24, y: 13, h: 9, kind: "round" }, { x: -5.5, y: 3, h: 10, kind: "round" }, { x: 25, y: 0, h: 9, kind: "birch" }, { x: 10, y: 19, h: 5, kind: "birch" }] });

const patio = model("Maison Patio", [
  lvl("t0", "Rez-de-chaussée", 2.9, [
    [0, 0, 15, 0, [["entrance", 4.2, 1.3], ["window", 11, 2.6, 2, 0.6]], { f: "brick-red" }],
    [15, 0, 15, 5.5, [["window", 2.7, 1.8]], { f: "brick-red" }],
    [15, 5.5, 6, 5.5, [["bay", 2.6, 3.6], ["bay", 6.6, 3.2]]],
    [6, 5.5, 6, 13, [["bay", 3.8, 5.4]]],
    [6, 13, 0, 13, [["window", 3, 2.6, 0.5, 1.9]], { f: "brick-red" }],
    [0, 13, 0, 0, [["window", 9, 1.2]], { f: "brick-red" }],
    [6, 0, 6, 5.5, [["passage", 4, 1.6]], { t: 0.2 }], [0, 5.5, 6, 5.5, [["passage", 4.4, 2]], { t: 0.2 }], [10.6, 0, 10.6, 5.5, [["door", 4.6, 0.85]], I],
  ], [["Entrée", "office", 0.15, 0.15, 5.9, 5.4], ["Séjour", "living", 0.15, 5.6, 5.85, 12.85], ["Cuisine", "kitchen", 6.1, 0.15, 10.54, 5.35], ["Suite", "bedroom", 10.66, 0.15, 14.85, 5.35]]),
], { type: "flat", pitch: 25, overhang: 0, parapet: 0.35 },
  { facade: "brick-red", roof: "roof-green", joinery: "joinery-black", floor: "concrete", interior: "plaster-white", shutters: null },
  [vol("tv0", "Terrasse", rect(6.15, 5.65, 15, 10), -0.12, 0.1, "concrete"), vol("tv1", "Mur du patio", rect(14.7, 5.65, 15, 13), -0.12, 2.2, "brick-red")],
  { ground: "grass", pool: null, trees: [{ x: 11, y: 11.4, h: 5.5, kind: "birch" }, { x: -4, y: 4, h: 8, kind: "round" }, { x: 19, y: -3, h: 8.5, kind: "round" }, { x: 20, y: 10, h: 7, kind: "round" }] });

export type Sample = { slug: string; model: BuildingModel; type: string; place: string; note: string };
export const SAMPLES: Sample[] = [
  { slug: "horizon", model: horizon, type: "Villa contemporaine", place: "Littoral", note: "Deux volumes décalés, étage bardé de cèdre au-dessus d'un séjour entièrement ouvert sur le bassin." },
  { slug: "longere", model: longere, type: "Maison traditionnelle", place: "Bretagne", note: "Murs de pierre de 45 cm, ardoise à 45° et percements réguliers." },
  { slug: "provence", model: provence, type: "Mas", place: "Provence", note: "Plan en L, toiture quatre pans à 19° et volets sauge." },
  { slug: "grange", model: barn, type: "Maison bois", place: "Lisière de forêt", note: "Une seule nef en bois brûlé sous une couverture de zinc." },
  { slug: "residence", model: residence, type: "Immeuble", place: "Centre-ville", note: "Quatre niveaux, huit logements traversants et balcons filants." },
  { slug: "patio", model: patio, type: "Maison de ville", place: "Parcelle étroite", note: "Un plan en L refermé sur un jardin, brique et toiture végétalisée." },
];
export const sample = (slug: string) => SAMPLES.find((s) => s.slug === slug);
