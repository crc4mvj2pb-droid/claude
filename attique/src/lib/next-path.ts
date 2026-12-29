/** Destination après connexion : uniquement un chemin interne. */
export const nextPath = (v?: string | string[]) => (typeof v === "string" && /^\/(?![/\\])[\w\-/#?=&.]*$/.test(v) ? v : "/espace");
