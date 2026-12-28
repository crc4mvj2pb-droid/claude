import { KeyguardError } from '../errors';
import type { Account, Secret } from '../types';

export const secretsOf = (a: Account): Secret[] =>
  [a.current, ...(a.candidate ? [a.candidate] : []), ...a.quarantine, ...a.history];

/** Une rotation est « ouverte » tant qu'un candidat ou un ancien candidat attend une confirmation. */
export const isUnresolved = (a: Account) => a.candidate !== null || a.quarantine.length > 0 || a.rotation.state !== 'idle';

/**
 * Invariant central de KEYGUARD, vérifié à CHAQUE écriture d'un compte, quel que soit l'appelant :
 * un secret ne peut disparaître du coffre que si l'identifiant principal résultant vient d'être
 * confirmé fonctionnel (`confirmedSecretId`), par un connecteur ou par l'utilisateur.
 */
export function assertNoCredentialLoss(before: Account, after: Account, confirmedSecretId?: string): void {
  const kept = new Map(secretsOf(after).map(s => [s.id, s.value]));
  const lost = secretsOf(before).filter(s => kept.get(s.id) !== s.value);
  if (!lost.length) return;
  const confirmed = confirmedSecretId !== undefined
    && after.current.id === confirmedSecretId
    && after.current.verifiedAt !== null
    && !lost.some(s => s.id === confirmedSecretId);
  // L'historique volontaire peut être vidé, mais uniquement quand rien n'est en suspens.
  const historyOnly = lost.every(s => before.history.some(h => h.id === s.id)) && !isUnresolved(before);
  if (!confirmed && !historyOnly) throw new KeyguardError('credential_loss_prevented');
}
