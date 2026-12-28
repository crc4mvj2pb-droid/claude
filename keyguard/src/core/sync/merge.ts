/**
 * Fusion de deux versions d'un même compte. Règle unique : aucun mot de passe connu d'un des deux
 * appareils ne disparaît. Ce qui est dépassé va dans l'historique ; ce qui est douteux est soumis à l'utilisateur.
 */
import { sameOtp } from '../crypto/otp';
import type { Account, Secret } from '../types';
import { assertNoCredentialLoss, secretsOf } from '../vault/guard';

const missing = (from: Secret[], into: Account) => {
  const have = new Set(secretsOf(into).map(s => s.id));
  return from.filter(s => !have.has(s.id));
};
const withHistory = (a: Account, extra: Secret[]): Account =>
  (extra.length ? { ...a, history: [...a.history, ...extra].sort((x, y) => y.createdAt - x.createdAt) } : a);

/** L'appareil local n'a rien modifié : on suit l'autre, en gardant à part ce qu'il aurait retiré sans preuve. */
export function follow(local: Account, remote: Account): Account {
  try {
    assertNoCredentialLoss(local, remote, remote.current.verifiedAt !== null ? remote.current.id : undefined);
    return remote;
  } catch { return withHistory(remote, missing(secretsOf(local), remote)); }
}

/** x a été prouvé fonctionnel APRÈS tout ce que y connaît : y est simplement en retard. */
const supersedes = (x: Account, y: Account) => {
  const proof = x.current.verifiedAt;
  return proof !== null && x.rotation.state === 'idle'
    && [y.current, ...(y.candidate ? [y.candidate] : []), ...y.quarantine].every(s => s.id === x.current.id || (s.createdAt <= proof && (s.verifiedAt ?? 0) <= proof));
};

/** x est parti du mot de passe de y et l'a remplacé ; y n'a rien prouvé ni essayé depuis. Un seul appareil a donc changé le mot de passe. */
const descends = (x: Account, y: Account) => x.rotation.state === 'idle' && y.rotation.state === 'idle'
  && !y.candidate && !y.quarantine.length && x.history.some(s => s.id === y.current.id) && !y.history.some(s => s.id === x.current.id)
  && (y.current.verifiedAt ?? 0) <= x.current.createdAt;

/** Une clé 2FA ajoutée d'un côté ne disparaît pas parce que l'autre a renommé le compte. Remplacée, elle reste à part. */
function mergeOtp(newer: Account, older: Account): Pick<Account, 'otp' | 'otpOld'> {
  const retired = (a: Account, b: Account) => !!b.otp && (a.otpOld ?? []).some(o => sameOtp(o, b.otp));
  const otp = newer.otp ? (retired(older, newer) && older.otp ? older.otp : newer.otp) : older.otp && !retired(newer, older) ? older.otp : null;
  const all = [newer.otp, older.otp, ...(newer.otpOld ?? []), ...(older.otpOld ?? [])].filter(o => !!o);
  return { otp, otpOld: all.filter((o, i) => !sameOtp(o, otp) && all.findIndex(x => sameOtp(x, o)) === i) };
}

/** Les deux appareils ont modifié ce compte. `newer` ne départage que les champs sans risque (nom, notes, fréquence…). */
export function reconcile(newer: Account, older: Account): Account {
  const both = [newer, older] as const;
  const merge = (lead: Account, other: Account): Account => ({
    ...newer, ...(newer.otp || older.otp || newer.otpOld || older.otpOld ? mergeOtp(newer, older) : {}),
    current: lead.current, candidate: lead.candidate, quarantine: lead.quarantine, history: lead.history,
    rotation: { ...lead.rotation, // Un ajout ponctuel déjà mené à bien sur un appareil ne doit pas être repris par l'autre.
      enabled: newer.rotation.queued && !lead.rotation.queued ? lead.rotation.enabled : lead.rotation.queued ? true : newer.rotation.enabled, everyDays: newer.rotation.everyDays },
    passwordChangedAt: lead.passwordChangedAt, breach: lead.breach ?? other.breach,
    // Une suppression ne l'emporte pas sur une modification concurrente.
    deletedAt: newer.deletedAt && older.deletedAt ? newer.deletedAt : null,
  });

  for (const [x, y] of [both, [older, newer] as const]) {
    if (supersedes(x, y) || descends(x, y)) { const m = merge(x, y); return withHistory(m, missing(secretsOf(y), m)); }
  }
  if (newer.current.id === older.current.id) {
    // Même identifiant principal : on garde l'état non résolu s'il existe, et l'union des candidats.
    const lead = newer.rotation.state !== 'idle' ? newer : older.rotation.state !== 'idle' ? older : newer;
    const other = lead === newer ? older : newer;
    const m = merge(lead, other);
    const pending = missing([...(other.candidate ? [other.candidate] : []), ...other.quarantine], m);
    const next = { ...m, quarantine: [...m.quarantine, ...pending] };
    return withHistory(next, missing(other.history, next));
  }
  // Deux identifiants principaux différents, aucune preuve décisive : seul un essai réel peut trancher.
  const [lead, other] = (older.current.verifiedAt ?? 0) > (newer.current.verifiedAt ?? 0) ? [older, newer] : [newer, older];
  const m = merge(lead, other);
  const pending = [...(lead.candidate ? [lead.candidate] : []), ...lead.quarantine, ...missing([...(other.candidate ? [other.candidate] : []), ...other.quarantine], m)]
    .filter(s => s.id !== other.current.id && s.id !== lead.current.id);
  const next: Account = {
    ...m, candidate: other.current, quarantine: pending,
    history: lead.history.filter(s => s.id !== other.current.id),
    rotation: { ...m.rotation, state: 'requires_action', reason: 'sync_conflict', attemptStarted: false },
  };
  return withHistory(next, missing(other.history, next));
}
