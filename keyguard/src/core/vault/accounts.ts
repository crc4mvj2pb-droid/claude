import { uuid } from '../crypto/random';
import { KeyguardError } from '../errors';
import { DAY } from '../security/analysis';
import type { Account, Category, Secret } from '../types';
import { assertResolved, type Vault } from './vault';

export interface AccountInput {
  name: string; url: string; username: string; password: string; category: Category; notes: string;
  /** Absent : inchangé (ou guidé pour un nouveau compte). */
  connectorId?: string;
}

export const newSecret = (value: string, now: number): Secret =>
  ({ id: uuid(), value, createdAt: now, verifiedAt: null, verifiedBy: null });

export const TRASH_DAYS = 30;
export const MAX_FREQUENCY = 730;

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
    notes: input.notes, favorite: false, createdAt: now, updatedAt: now, passwordChangedAt: now, connectorId,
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
      if (a.deletedAt && a.deletedAt < limit && a.rotation.state === 'idle') await this.purge(a.id);
    }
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

  setSchedule(id: string, enabled: boolean, everyDays: number) {
    if (!Number.isInteger(everyDays) || everyDays < 1 || everyDays > MAX_FREQUENCY) throw new RangeError('everyDays');
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', id);
      a.rotation.enabled = enabled;
      a.rotation.everyDays = everyDays;
      a.rotation.nextAt = enabled ? nextDate(a, tx.now) : null;
      a.rotation.dueNotifiedAt = null;
      tx.put('accounts', a);
    });
  }

  setBreach(id: string, secretId: string, count: number) {
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', id);
      if (a.current.id !== secretId) return; // le mot de passe a changé pendant la requête
      a.breach = { secretId, checkedAt: tx.now, count };
      tx.put('accounts', a);
      if (count > 0 && this.vault.settings.notifications.security) {
        tx.put('notifications', { id: `breach-${secretId}`, at: tx.now, kind: 'breach_found', accountId: id, accountName: a.name, count, read: false });
      }
    });
  }
}
