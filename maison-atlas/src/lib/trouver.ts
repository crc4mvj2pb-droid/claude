/** « Trouver mon parfum » : trois questions. Chaque réponse rapproche d'une ou plusieurs villes. */
type Choice = { id: string; label: string; /** repris dans le résultat */ echo: string; pts: Record<string, number> };
export type Question = { id: "heure" | "matiere" | "trace"; title: string; choices: Choice[] };

export const QUESTIONS: Question[] = [
  { id: "heure", title: "Quelle heure vous ressemble ?", choices: [
    { id: "matin", label: "Le matin", echo: "le matin", pts: { tokyo: 2, rome: 2 } },
    { id: "apres-midi", label: "Le plein après-midi", echo: "le plein après-midi", pts: { "new-york": 2, rome: 1 } },
    { id: "couchant", label: "Le soleil qui descend", echo: "le soleil qui descend", pts: { mexico: 2, "new-york": 1 } },
    { id: "nuit", label: "La nuit", echo: "la nuit", pts: { paris: 2, london: 2 } },
  ] },
  { id: "matiere", title: "Quelle matière d'abord ?", choices: [
    { id: "pierre", label: "Une pierre mouillée", echo: "une pierre mouillée", pts: { paris: 3 } },
    { id: "etoffe", label: "Une étoffe très fine", echo: "une étoffe très fine", pts: { london: 3 } },
    { id: "feuille", label: "Une feuille d'olivier", echo: "une feuille d'olivier", pts: { rome: 3 } },
    { id: "petale", label: "Un pétale", echo: "un pétale", pts: { tokyo: 3 } },
    { id: "mur", label: "Un mur encore chaud", echo: "un mur encore chaud", pts: { mexico: 3 } },
    { id: "cuir", label: "Un cuir souple", echo: "un cuir souple", pts: { "new-york": 3 } },
  ] },
  { id: "trace", title: "Que laissez-vous derrière vous ?", choices: [
    { id: "fraicheur", label: "Une fraîcheur", echo: "une fraîcheur", pts: { rome: 2, paris: 2, tokyo: 1 } },
    { id: "douceur", label: "Une douceur", echo: "une douceur", pts: { london: 2, tokyo: 2, mexico: 1 } },
    { id: "chaleur", label: "Une chaleur", echo: "une chaleur", pts: { mexico: 2, "new-york": 1, london: 1 } },
    { id: "epice", label: "Une épice", echo: "une épice", pts: { "new-york": 2, mexico: 1 } },
  ] },
];

/** Classe les parfums disponibles, du plus proche au plus éloigné. À égalité, la matière choisie l'emporte. */
export function rank(answers: string[], slugs: string[]) {
  const picked = answers.map((id, i) => QUESTIONS[i]?.choices.find((c) => c.id === id));
  const score = (s: string) => picked.reduce((n, c, i) => n + (c?.pts[s] ?? 0) * (i === 1 ? 1.01 : 1), 0);
  return slugs.map((slug) => ({ slug, score: score(slug) })).sort((a, b) => b.score - a.score);
}
