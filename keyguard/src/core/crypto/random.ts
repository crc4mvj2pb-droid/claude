import type { Bytes } from './bytes';

export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
export const uuid = (): string => crypto.randomUUID();

/** Entier uniforme dans [0, max[ par échantillonnage avec rejet (aucun biais modulo). */
export function randomInt(max: number): number {
  if (!Number.isInteger(max) || max < 1 || max > 0xffffffff) throw new RangeError('randomInt');
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let x: number;
  do { x = crypto.getRandomValues(buf)[0]!; } while (x >= limit);
  return x % max;
}
