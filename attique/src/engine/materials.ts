/** Catalogue des finitions. `texture` désigne un générateur procédural (viewer) et un shader Cycles (worker). */
export type MaterialUse = "facade" | "roof" | "floor" | "joinery" | "interior" | "ground";
export type TextureKind =
  | "plain" | "plaster" | "concrete" | "planks" | "brick" | "stone" | "tiles" | "slate" | "parquet" | "tile" | "gravel" | "grass" | "water" | "glass" | "metal" | "fabric" | "leaf";

export type Material = {
  id: string; label: string; color: string; rough: number; metal?: number; texture: TextureKind;
  /** Taille réelle du motif, en mètres. */
  size?: number; uses: MaterialUse[];
};

const M = (id: string, label: string, color: string, rough: number, texture: TextureKind, uses: MaterialUse[], extra: Partial<Material> = {}): Material =>
  ({ id, label, color, rough, texture, uses, ...extra });

export const MATERIALS: Material[] = [
  M("plaster-white", "Enduit blanc", "#ECEAE4", 0.92, "plaster", ["facade", "interior"], { size: 2 }),
  M("plaster-sand", "Enduit sable", "#D3C2A4", 0.92, "plaster", ["facade", "interior"], { size: 2 }),
  M("plaster-grey", "Enduit gris perle", "#B4B6B4", 0.92, "plaster", ["facade", "interior"], { size: 2 }),
  M("plaster-ochre", "Enduit ocre", "#C99A63", 0.92, "plaster", ["facade"], { size: 2 }),
  M("concrete", "Béton banché", "#A6A5A0", 0.8, "concrete", ["facade", "interior", "floor"], { size: 2.7 }),
  M("concrete-dark", "Béton anthracite", "#55585A", 0.8, "concrete", ["facade"], { size: 2.7 }),
  M("wood-cedar", "Bardage cèdre", "#9A6A43", 0.68, "planks", ["facade"], { size: 1.2 }),
  M("wood-larch", "Bardage mélèze", "#B98F5F", 0.7, "planks", ["facade"], { size: 1.2 }),
  M("wood-burnt", "Bois brûlé", "#2B2826", 0.75, "planks", ["facade"], { size: 1.2 }),
  M("brick-red", "Brique rouge", "#97553F", 0.9, "brick", ["facade", "interior"], { size: 0.92 }),
  M("brick-white", "Brique blanchie", "#D2CCC1", 0.9, "brick", ["facade", "interior"], { size: 0.92 }),
  M("stone", "Pierre de pays", "#B5A68C", 0.93, "stone", ["facade", "interior"], { size: 2.4 }),
  M("roof-clay", "Tuile terre cuite", "#A2583B", 0.85, "tiles", ["roof"], { size: 1.6 }),
  M("roof-slate", "Ardoise", "#444C55", 0.62, "slate", ["roof"], { size: 1.6 }),
  M("roof-zinc", "Zinc à joint debout", "#7D868C", 0.42, "metal", ["roof", "facade"], { size: 2, metal: 0.75 }),
  M("roof-gravel", "Toiture gravillonnée", "#A3A19B", 0.95, "gravel", ["roof"], { size: 1.5 }),
  M("roof-green", "Toiture végétalisée", "#74834E", 1, "grass", ["roof"], { size: 3 }),
  M("joinery-black", "Aluminium noir", "#1D2023", 0.42, "plain", ["joinery"], { metal: 0.3 }),
  M("joinery-white", "Laqué blanc", "#EDEDEB", 0.45, "plain", ["joinery"]),
  M("joinery-bronze", "Bronze anodisé", "#5B4A3A", 0.4, "plain", ["joinery"], { metal: 0.5 }),
  M("joinery-oak", "Chêne", "#A97C4E", 0.55, "plain", ["joinery"]),
  M("joinery-sage", "Vert sauge", "#7E8C78", 0.55, "plain", ["joinery"]),
  M("floor-oak", "Parquet chêne", "#B88D5F", 0.5, "parquet", ["floor"], { size: 1.8 }),
  M("floor-walnut", "Parquet noyer", "#75492F", 0.48, "parquet", ["floor"], { size: 1.8 }),
  M("floor-tile", "Grès cérame clair", "#CFCCC4", 0.35, "tile", ["floor"], { size: 1.6 }),
  M("floor-slate", "Grès cérame ardoise", "#5C6063", 0.4, "tile", ["floor"], { size: 1.6 }),
  M("deck", "Terrasse bois", "#94714F", 0.75, "planks", ["floor"], { size: 1.2 }),
  M("grass", "Pelouse", "#5F7A39", 1, "grass", ["ground"], { size: 4 }),
  M("gravel", "Gravier", "#BDB5A6", 0.98, "gravel", ["ground"], { size: 1.5 }),
  // Internes : non proposées dans le sélecteur.
  M("glass", "Vitrage", "#BFD3DA", 0.02, "glass", []),
  M("water", "Eau", "#2F7F95", 0.04, "water", []),
  M("pool-liner", "Bassin", "#8FC3CC", 0.5, "tile", [], { size: 0.6 }),
  M("cut", "Coupe", "#22303B", 0.9, "plain", []),
  M("ceiling", "Plafond", "#F1F0EC", 0.95, "plain", []),
  M("steel", "Inox", "#B9BDBF", 0.28, "plain", [], { metal: 1 }),
  M("ceramic", "Céramique", "#F4F4F2", 0.12, "plain", []),
  M("fabric-linen", "Lin", "#C9C2B4", 0.98, "fabric", [], { size: 0.6 }),
  M("fabric-blue", "Laine bleue", "#33506B", 0.98, "fabric", [], { size: 0.6 }),
  M("fabric-white", "Coton blanc", "#EEEDE9", 0.98, "fabric", [], { size: 0.6 }),
  M("wood-dark", "Bois sombre", "#4A3526", 0.5, "planks", [], { size: 1.2 }),
  M("bark", "Écorce", "#5D4F42", 1, "plain", []),
  M("bark-birch", "Écorce de bouleau", "#CFC9BE", 0.9, "plain", []),
  M("leaf", "Feuillage", "#5E7B34", 0.75, "leaf", []),
  M("leaf-light", "Feuillage clair", "#8AA047", 0.75, "leaf", []),
  M("needle", "Aiguilles", "#37553A", 0.85, "leaf", []),
];

const index = new Map(MATERIALS.map((m) => [m.id, m]));
export const material = (id: string): Material => index.get(id) ?? index.get("plaster-white")!;
export const isMaterial = (id: string) => index.has(id);
export const materialsFor = (use: MaterialUse) => MATERIALS.filter((m) => m.uses.includes(use));
