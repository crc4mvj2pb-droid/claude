import { fold } from '../messages';

/** Un résultat commence par le nom, puis par un mot, puis contient la recherche ailleurs. */
export function rank(q: string, label: string, detail: string) {
  const a = fold(label), b = fold(detail);
  return a.startsWith(q) ? 0 : a.split(/\s+/).some(w => w.startsWith(q)) ? 1 : a.includes(q) ? 2 : b.includes(q) ? 3 : -1;
}
