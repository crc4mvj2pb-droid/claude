import { randomInt } from './crypto/random';
import { KeyguardError } from './errors';
import type { GeneratorOptions } from './types';

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.?/|~';
const AMBIGUOUS = new Set('Il1O0o|B8S5Z2');

export const MIN_LENGTH = 8;
export const MAX_LENGTH = 64;

export type Complexity = 'standard' | 'strong' | 'maximum';
export const PRESETS: Record<Complexity, GeneratorOptions> = {
  standard: { length: 14, upper: true, lower: true, digits: true, symbols: false, excludeAmbiguous: true },
  strong: { length: 20, upper: true, lower: true, digits: true, symbols: true, excludeAmbiguous: false },
  maximum: { length: 32, upper: true, lower: true, digits: true, symbols: true, excludeAmbiguous: false },
};

function classes(o: GeneratorOptions): string[] {
  const all = [o.upper && UPPER, o.lower && LOWER, o.digits && DIGITS, o.symbols && SYMBOLS].filter((c): c is string => !!c);
  return o.excludeAmbiguous ? all.map(c => [...c].filter(ch => !AMBIGUOUS.has(ch)).join('')) : all;
}

/**
 * Tire chaque caractère uniformément via le CSPRNG du système. Si une classe demandée manque,
 * le tirage ENTIER est rejeté : tous les mots de passe conformes restent équiprobables
 * (forcer « un caractère de chaque » à une position donnée introduirait un biais).
 */
export function generatePassword(o: GeneratorOptions): string {
  const sets = classes(o);
  if (sets.length === 0 || !Number.isInteger(o.length) || o.length < MIN_LENGTH || o.length > MAX_LENGTH) {
    throw new KeyguardError('weak_generator');
  }
  const alphabet = sets.join('');
  for (;;) {
    let out = '';
    for (let i = 0; i < o.length; i++) out += alphabet[randomInt(alphabet.length)];
    if (sets.every(s => [...out].some(c => s.includes(c)))) return out;
  }
}

/** Entropie en bits (borne haute : la contrainte de présence des classes en retire une fraction négligeable). */
export function entropyBits(o: GeneratorOptions): number {
  const n = classes(o).join('').length;
  return n ? o.length * Math.log2(n) : 0;
}
