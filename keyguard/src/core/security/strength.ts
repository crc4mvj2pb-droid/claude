/** Estimation réaliste (dictionnaires, motifs, dates…) via zxcvbn, exécutée localement. Chargée à la demande. */
export interface Strength { score: 0 | 1 | 2 | 3 | 4; guessesLog10: number }
export type StrengthLevel = 'weak' | 'fair' | 'strong';

type Check = (password: string, inputs?: string[]) => Strength;
let check: Check | null = null;
let loading: Promise<void> | null = null;

export function loadStrength(): Promise<void> {
  loading ??= (async () => {
    const [{ ZxcvbnFactory }, common, fr] = await Promise.all([
      import('@zxcvbn-ts/core'), import('@zxcvbn-ts/language-common'), import('@zxcvbn-ts/language-fr'),
    ]);
    const z = new ZxcvbnFactory({
      graphs: common.adjacencyGraphs, dictionary: { ...common.dictionary, ...fr.dictionary },
    });
    check = (p, inputs = []) => {
      const r = z.check(p.slice(0, 128), inputs);
      return { score: r.score as Strength['score'], guessesLog10: r.guessesLog10 };
    };
  })();
  return loading;
}

export function strengthOf(password: string, inputs: string[] = []): Strength {
  if (!check) throw new Error('loadStrength() doit être attendu au démarrage');
  if (!password) return { score: 0, guessesLog10: 0 };
  return check(password, inputs.filter(Boolean));
}

export const levelOf = (s: Strength): StrengthLevel => (s.score >= 4 ? 'strong' : s.score === 3 ? 'fair' : 'weak');
