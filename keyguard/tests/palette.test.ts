import { describe, expect, it } from 'vitest';
import { fold } from '../src/app/messages';
import { rank } from '../src/app/ui/rank';

describe('recherche rapide', () => {
  const r = (q: string, label: string, detail = '') => rank(fold(q), label, detail);
  it('ignore accents et majuscules', () => { expect(r('epar', 'Épargne Lys')).toBe(0); expect(r('CINÉ', 'Cinéroute')).toBe(0); });
  it('classe le début du nom, puis un mot, puis le reste', () => { expect([r('ly', 'Lys'), r('ly', 'Épargne Lys'), r('ly', 'Analyse'), r('ly', 'Autre', 'ly@x.example')]).toEqual([0, 1, 2, 3]); });
  it('écarte ce qui ne correspond pas', () => { expect(r('zz', 'Banque', 'moi')).toBe(-1); });
});
