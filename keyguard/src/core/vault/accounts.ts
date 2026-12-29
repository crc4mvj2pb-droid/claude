import { sameOtp, type Otp } from '../crypto/otp';
import { uuid } from '../crypto/random';
import { KeyguardError } from '../errors';
import { DAY, isScheduled } from '../security/analysis';
import type { Account, Category, Secret } from '../types';
import { isUnresolved } from './guard';
import { assertResolved, type Vault } from './vault';

export interface AccountInput {
  name: string; url: string; username: string; password: string; category: Category; notes: string;
  /** Absent : inchangé (ou guidé pour un nouveau compte). */
  connectorId?: string;
  /** Absent : inchangée. null : retirée. */
  otp?: Otp | null;
}

export const newSecret = (value: string, now: number): Secret =>
  ({ id: uuid(), value, createdAt: now, verifiedAt: null, verifiedBy: null });

export const TRASH_DAYS = 30;
export const MAX_FREQUENCY = 730;
export const MAX_EVENTS = 1000, MAX_NOTIFICATIONS = 200;

/** N'accepte que http(s) : un lien javascript: ou file: ne doit jamais devenir cliquable. */
export function normalizeUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return '';
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]+:\d/.test(s) ? s : `https://${s}`);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') && !u.username ? u.href : null;
  } catch { return null; }
}

export function buildAccount(input: AccountInput, now: number, everyDays: number, connectorId = 'manual'): Account {
  return {
    id: uuid(), name: input.name.trim(), url: input.url, username: input.username.trim(), category: input.category,
    notes: input.notes, ...(input.otp && { otp: input.otp }), favorite: false, createdAt: now, updatedAt: now, passwordChangedAt: now, connectorId,
    current: newSecret(input.password, now), candidate: null, quarantine: [], history: [],
    rotation: { enabled: false, everyDays, nextAt: null, state: 'idle', reason: null, operationId: null, attemptStarted: false, deviceId: null, dueNotifiedAt: null },
    breach: null, deletedAt: null,
  };
}

/** Jamais de rotation immédiate à l'activation : au moins 24 h pour changer d'avis. */
export const nextDate = (a: Account, now: number) => Math.max(a.passwordChangedAt + a.rotation.everyDays * DAY, now + DAY);

export class AccountService {
  constructor(private readonly vault: Vault) {}

  add(input: AccountInput): Promise<Account> {
    return this.vault.mutate(tx => {
      const a = buildAccount(input, tx.now, this.vault.settings.rotation.defaultDays, input.connectorId);
      tx.put('accounts', a);
      tx.event('account_added', { accountId: a.id, accountName: a.name });
      return a;
    });
  }

  /** Import groupé : tout ou rien. */
  addMany(inputs: AccountInput[]): Promise<number> {
    return this.vault.mutate(tx => {
      for (const i of inputs) tx.put('accounts', buildAccount(i, tx.now, this.vault.settings.rotation.defaultDays));
      tx.event('accounts_imported', { detail: String(inputs.length) });
      return inputs.length;
    });
  }

  update(id: string, input: AccountInput): Promise<void> {
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', id);
      if (input.password !== a.current.value) {
        assertResolved(a);
        // Changement manuel : l'ancien reste toujours récupérable, une faute de frappe ne doit rien coûter.
        a.history = [a.current, ...a.history];
        a.current = newSecret(input.password, tx.now);
        a.passwordChangedAt = tx.now;
        if (a.rotation.enabled) a.rotation.nextAt = nextDate(a, tx.now);
        tx.event('password_changed', { accountId: id, accountName: input.name, detail: 'edit' });
      } else tx.event('account_updated', { accountId: id, accountName: input.name });
      if (input.connectorId && input.connectorId !== a.connectorId) { assertResolved(a); a.connectorId = input.connectorId; }
      if (input.otp !== undefined && !sameOtp(input.otp, a.otp)) {
        if (a.otp) a.otpOld = [a.otp, ...(a.otpOld ?? []).filter(o => !sameOtp(o, a.otp))];
        a.otpOld = (a.otpOld ?? []).filter(o => !sameOtp(o, input.otp));
      }
      if (input.otp !== undefined) a.otp = input.otp;
      a.name = input.name.trim(); a.url = input.url; a.username = input.username.trim();
      a.category = input.category; a.notes = input.notes; a.updatedAt = tx.now;
      tx.put('accounts', a);
    });
  }

  toggleFavorite(id: string) {
    return this.vault.mutate(tx => { const a = tx.get('accounts', id); a.favorite = !a.favorite; tx.put('accounts', a); });
  }

  trash(id: string) {
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', id);
      if (a.rotation.state === 'in_progress') throw new KeyguardError('rotation_running');
      a.deletedAt = tx.now;
      tx.put('accounts', a);
      tx.event('account_trashed', { accountId: id, accountName: a.name });
    });
  }
  restore(id: string) {
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', id);
      a.deletedAt = null;
      if (a.rotation.enabled && a.rotation.state === 'idle') a.rotation.nextAt = Math.max(a.rotation.nextAt ?? 0, tx.now + DAY);
      tx.put('accounts', a);
      tx.event('account_restored', { accountId: id, accountName: a.name });
    });
  }
  purge(id: string) {
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', id);
      // Deux identifiants en attente : effacer le compte reviendrait à perdre les deux d'un coup.
      assertResolved(a);
      tx.delete('accounts', id);
      tx.event('account_purged', { accountId: id, accountName: a.name });
    });
  }
  /** Vide la corbeille des éléments expirés, sauf ceux dont la rotation n'est pas résolue. */
  async purgeExpired() {
    const limit = this.vault.clock() - TRASH_DAYS * DAY;
    for (const a of this.vault.list('accounts')) {
      if (a.deletedAt && a.deletedAt < limit && !isUnresolved(a)) await this.purge(a.id);
    }
  }

  /** Le journal ne grossit pas sans fin : il ralentirait l'ouverture et finirait par dépasser ce qu'un serveur accepte. */
  async trimJournal() {
    const old = <T extends { id: string }>(l: T[], at: (x: T) => number, keep: number) => l.sort((a, b) => at(b) - at(a)).slice(keep);
    const events = this.vault.list('events'), backup = events.reduce<string | null>((m, e) => (e.type === 'backup_exported' && (!m || e.at > this.vault.get('events', m)!.at) ? e.id : m), null);
    const drop = [...old(events, e => e.at, MAX_EVENTS).filter(e => e.id !== backup).map(e => ['events', e.id] as const), ...old(this.vault.list('notifications'), n => n.at, MAX_NOTIFICATIONS).map(n => ['notifications', n.id] as const)];
    if (drop.length) await this.vault.mutate(tx => { for (const [c, id] of drop) tx.delete(c, id); });
  }

  clearHistory(id: string) {
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', id);
      assertResolved(a);
      a.history = [];
      tx.put('accounts', a);
      tx.event('history_cleared', { accountId: id, accountName: a.name });
    });
  }

  clearOldOtp(id: string) {
    return this.vault.mutate(tx => { const a = tx.get('accounts', id); a.otpOld = []; tx.put('accounts', a); tx.event('account_updated', { accountId: id, accountName: a.name }); });
  }

  setSchedule(id: string, enabled: boolean, everyDays: number) {
    if (!Number.isInteger(everyDays) || everyDays < 1 || everyDays > MAX_FREQUENCY) throw new RangeError('everyDays');
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', id);
      a.rotation.enabled = enabled;
      a.rotation.everyDays = everyDays;
      a.rotation.nextAt = enabled ? nextDate(a, tx.now) : null;
      a.rotation.dueNotifiedAt = null;
      a.rotation.queued = null;
      tx.put('accounts', a);
    });
  }

  /**
   * Rejoint le prochain cycle de rotation. Ne contacte aucun service : à l'échéance, c'est le moteur habituel
   * qui agit, avec ses sauvegardes et ses vérifications. Refusé si une rotation attend déjà une issue.
   */
  joinNextCycle(ids: string[]): Promise<number> {
    return this.vault.mutate(tx => {
      const at = nextCycle(this.vault.list('accounts'), ids, tx.now);
      for (const id of ids) {
        const a = tx.get('accounts', id);
        if (a.deletedAt) throw new KeyguardError('not_found');
        if (a.rotation.state === 'in_progress') throw new KeyguardError('rotation_running');
        assertResolved(a);
        if (isQueued(a)) continue;
        const { enabled, nextAt } = a.rotation;
        a.rotation = { ...a.rotation, enabled: true, nextAt: enabled && nextAt !== null ? Math.min(nextAt, at) : at, dueNotifiedAt: null, queued: { at: tx.now, before: { enabled, nextAt } } };
        tx.put('accounts', a);
        tx.event('rotation_queued', { accountId: id, accountName: a.name });
      }
      return at;
    });
  }
  leaveNextCycle(id: string) {
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', id);
      if (a.rotation.state === 'in_progress') throw new KeyguardError('rotation_running');
      if (!a.rotation.queued) return;
      const { enabled, nextAt } = a.rotation.queued.before;
      a.rotation = { ...a.rotation, enabled, nextAt: enabled && nextAt !== null ? Math.max(nextAt, tx.now + HOUR) : null, dueNotifiedAt: null, queued: null };
      tx.put('accounts', a);
    });
  }
}

const HOUR = 3_600_000;
export const isQueued = (a: Account) => !!a.rotation.queued && a.rotation.enabled;
/**
 * Prochain cycle : la date de la prochaine rotation déjà prévue d'un autre compte. Jamais avant une heure, pour pouvoir
 * se raviser ; et jamais au-delà de 7 jours, sinon un mot de passe exposé attendrait trop. Sans planning : demain.
 */
export function nextCycle(all: Account[], joining: string[], now: number): number {
  const dates = all.filter(a => !a.deletedAt && !joining.includes(a.id) && isScheduled(a) && a.rotation.nextAt! >= now + HOUR).map(a => a.rotation.nextAt!);
  return dates.length ? Math.min(...dates, now + 7 * DAY) : now + DAY;
}
