/** Offres, crédits et droits. Seule source pour la page Tarifs, les contrôles serveur et le paiement. */
export type PlanId = "free" | "home" | "pro" | "studio";
export type ExportFormat = "png" | "svg" | "glb" | "obj" | "stl" | "dxf";
export type Plan = {
  id: PlanId; name: string; audience: string; monthly: number; yearly: number; credits: number; projects: number | null;
  watermark: boolean; exports: ExportFormat[]; cycles: boolean; maxRender: number; pitch: string;
};

/** Montants en euros, à valider avant commercialisation. `yearly` : prix mensuel en facturation annuelle. */
export const PLANS: Plan[] = [
  { id: "free", name: "Découverte", audience: "Pour essayer", monthly: 0, yearly: 0, credits: 3, projects: 2, watermark: true, exports: ["png", "svg"], cycles: false, maxRender: 1280, pitch: "Trois crédits offerts, une seule fois, sans carte bancaire." },
  { id: "home", name: "Maison", audience: "Particuliers", monthly: 19, yearly: 15, credits: 15, projects: 10, watermark: false, exports: ["png", "svg", "glb", "stl"], cycles: true, maxRender: 1920, pitch: "Le temps d'un projet : construire, agrandir, convaincre." },
  { id: "pro", name: "Atelier", audience: "Architectes et constructeurs", monthly: 59, yearly: 47, credits: 60, projects: null, watermark: false, exports: ["png", "svg", "glb", "obj", "stl", "dxf"], cycles: true, maxRender: 2560, pitch: "Tous les formats d'échange et un nombre de projets illimité." },
  { id: "studio", name: "Agence", audience: "Promoteurs et agences", monthly: 149, yearly: 119, credits: 200, projects: null, watermark: false, exports: ["png", "svg", "glb", "obj", "stl", "dxf"], cycles: true, maxRender: 3840, pitch: "Des volumes de rendu pour des programmes entiers." },
];
export const plan = (id: string): Plan => PLANS.find((p) => p.id === id) ?? PLANS[0];

export const PACKS = [
  { id: "pack10", credits: 10, price: 15 },
  { id: "pack50", credits: 50, price: 60 },
] as const;
export type PackId = (typeof PACKS)[number]["id"];

export const COST = { analysis: 1, cycles: 1 };
export const FORMAT_LABEL: Record<ExportFormat, { name: string; use: string }> = {
  png: { name: "PNG", use: "Rendus" }, svg: { name: "SVG", use: "Plan 2D coté" }, glb: { name: "GLB", use: "Blender, web, réalité augmentée" },
  obj: { name: "OBJ", use: "SketchUp, 3ds Max, Rhino" }, stl: { name: "STL", use: "Impression 3D" }, dxf: { name: "DXF", use: "AutoCAD, plan 2D" },
};
