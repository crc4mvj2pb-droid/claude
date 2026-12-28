import { KeyguardError } from '../errors';
import type { StoragePort } from './storage';

/** Ralentit les essais dans l'application. Face à une copie du coffre, c'est Argon2id qui protège. */
const FREE = 4;
export const delayAfter = (failures: number) => (failures <= FREE ? 0 : Math.min(15 * 2 ** (failures - FREE - 1), 900) * 1000);

export async function assertAllowed(storage: StoragePort, now: number) {
  if ((await storage.readAttempts()).blockedUntil > now) throw new KeyguardError('throttled');
}
export async function recordFailure(storage: StoragePort, now: number): Promise<number> {
  const log = await storage.readAttempts();
  const failures = [...log.failures, now].slice(-50);
  const blockedUntil = now + delayAfter(failures.length);
  await storage.writeAttempts({ failures, blockedUntil });
  return blockedUntil;
}
