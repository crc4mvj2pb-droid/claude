import { uuid } from '../crypto/random';
import { isScheduled } from '../security/analysis';
import type { Account } from '../types';
import type { Vault } from '../vault/vault';
import type { RotationEngine } from './engine';

export const dueAccounts = (accounts: Account[], now: number) =>
  accounts.filter(a => !a.deletedAt && isScheduled(a) && a.rotation.nextAt! <= now)
    .sort((a, b) => a.rotation.nextAt! - b.rotation.nextAt!);

/** Ne fonctionne que coffre déverrouillé : sans la clé, rien ne peut (ni ne doit) lire un mot de passe. */
export class Scheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  constructor(private readonly vault: Vault, private readonly engine: RotationEngine,
    /** Avant une échéance : se mettre à jour, pour ne pas refaire ce qu'un autre appareil vient de faire. false = reporter. */
    private readonly prepare: () => Promise<boolean> = async () => true) {}

  start(everyMs = 10_000) { this.timer = setInterval(() => void this.tick(), everyMs); void this.tick(); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  /** Une rotation à la fois : un incident ne peut pas toucher plusieurs comptes d'un coup. */
  async tick(): Promise<void> {
    if (this.busy || this.vault.locked) return;
    this.busy = true;
    try {
      if (!dueAccounts(this.vault.list('accounts'), this.vault.clock()).length || !(await this.prepare())) return;
      for (const { id } of dueAccounts(this.vault.list('accounts'), this.vault.clock())) {
        try {
          if (this.vault.settings.rotation.autoRun) await this.engine.rotate(id, 'scheduled');
          else await this.announce(id);
        } catch { /* verrouillage ou lancement manuel concurrent : le prochain passage reprendra ce compte */ }
      }
    } finally { this.busy = false; }
  }

  private announce(id: string) {
    return this.vault.mutate(tx => {
      const a = tx.get('accounts', id);
      if (a.rotation.dueNotifiedAt) return;
      a.rotation.dueNotifiedAt = tx.now;
      tx.put('accounts', a);
      tx.put('notifications', { id: uuid(), at: tx.now, kind: 'rotation_due', accountId: id, accountName: a.name, read: false });
    });
  }
}
