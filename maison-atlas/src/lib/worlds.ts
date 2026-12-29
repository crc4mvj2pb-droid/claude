/**
 * Direction artistique de chaque univers. Les textes, prix et images s'éditent dans l'administration ;
 * ce fichier porte ce qui relève du design : palette, composition, façon dont le lieu se révèle.
 */
export type World = {
  bg: string; fg: string; muted: string; accent: string; line: string;
  dark: boolean;
  /** masque de révélation (voir globals.css) */
  reveal: "reflet" | "rideau" | "feuillage" | "souffle" | "soleil" | "facades";
  /** composition de la première section et du récit */
  scene: "reflet" | "salon" | "jardin" | "vide" | "horizon" | "verticale";
  notes: "strates" | "colonnes" | "derive";
  /** halo coloré au survol dans la collection */
  glow: string;
  detailLabel: string;
};
export const WORLDS: Record<string, World> = {
  paris: { bg: "#0f0f10", fg: "#efe9dd", muted: "#a59e90", accent: "#cfa865", line: "#ffffff24", dark: true, reveal: "reflet", scene: "reflet", notes: "strates", glow: "#c9974a", detailLabel: "Pavés après la pluie" },
  london: { bg: "#efe6d5", fg: "#1c1813", muted: "#6b604f", accent: "#80622f", line: "#1c181326", dark: false, reveal: "rideau", scene: "salon", notes: "colonnes", glow: "#d8bd86", detailLabel: "Iris blanc" },
  rome: { bg: "#e7e7d6", fg: "#22261a", muted: "#5c6149", accent: "#566030", line: "#22261a26", dark: false, reveal: "feuillage", scene: "jardin", notes: "derive", glow: "#9aa565", detailLabel: "Rameau d'olivier" },
  tokyo: { bg: "#f6efed", fg: "#292325", muted: "#73656a", accent: "#9c5a60", line: "#29232522", dark: false, reveal: "souffle", scene: "vide", notes: "derive", glow: "#e3b7b8", detailLabel: "Cerisier en fleurs" },
  mexico: { bg: "#2a150d", fg: "#f7e6d2", muted: "#c9a58b", accent: "#f0925a", line: "#ffffff24", dark: true, reveal: "soleil", scene: "horizon", notes: "strates", glow: "#e2703a", detailLabel: "Piment rouge" },
  "new-york": { bg: "#d8d5cf", fg: "#151413", muted: "#55514b", accent: "#6d4e22", line: "#15141330", dark: false, reveal: "facades", scene: "verticale", notes: "colonnes", glow: "#b7a37f", detailLabel: "Feuilles de thé noir" },
};
const FALLBACK: World = { ...WORLDS.london!, bg: "#f4f0e7", glow: "#c8bda8", detailLabel: "Matière" };
export const world = (slug: string) => WORLDS[slug] ?? FALLBACK;
export const worldVars = (w: World) => ({ "--bg": w.bg, "--fg": w.fg, "--muted": w.muted, "--accent": w.accent, "--line": w.line, "--glow": w.glow }) as React.CSSProperties;

/** Rendus du flacon disponibles. Un parfum sans rendu dédié utilise la photo de campagne définie dans l'administration. */
export const RENDERED = Object.keys(WORLDS);
export const minutes = (t: string) => { const [h, m] = t.split(":").map(Number); return (h ?? 0) * 60 + (m ?? 0); };
