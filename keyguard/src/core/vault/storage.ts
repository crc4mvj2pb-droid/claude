import type { Sealed, VaultHeader } from '../crypto/keyring';
import type { CollectionName } from '../types';

/** Un enregistrement chiffré. Seuls ces champs sont lisibles sans la clé (voir docs/SECURITY.md). */
export interface StoredRecord extends Sealed {
  key: string;
  collection: CollectionName;
  id: string;
  /** Compteur de version : socle de la future synchronisation multi-appareils. */
  rev: number;
  updatedAt: number;
}

/** Tentatives de déverrouillage échouées, seules données inscriptibles coffre verrouillé. Aucun secret. */
export interface AttemptLog { failures: number[]; blockedUntil: number }

/** Repères de synchronisation, propres à l'appareil. `tag` = IV de la version connue du serveur. */
export interface SyncState { cursor: number; headerSeq: number; headerTag: string; records: Record<string, { seq: number; tag: string }> }

/** Changement de clé demandé au serveur, issue pas encore connue. `secret` est scellé par la clé actuelle. */
export interface PendingRekey { header: VaultHeader; secret: Sealed }

export interface WriteBatch { header?: VaultHeader; put?: StoredRecord[]; del?: string[]; sync?: SyncState; rekey?: PendingRekey | null }

/** Port de stockage. `write` DOIT être atomique et durable avant de se résoudre. */
export interface StoragePort {
  readHeader(): Promise<VaultHeader | null>;
  readAll(): Promise<StoredRecord[]>;
  write(batch: WriteBatch): Promise<void>;
  readAttempts(): Promise<AttemptLog>;
  writeAttempts(log: AttemptLog): Promise<void>;
  readSync(): Promise<SyncState>;
  writeSync(s: SyncState): Promise<void>;
  readRekey(): Promise<PendingRekey | null>;
  destroy(): Promise<void>;
}

/** Stockage volatile : mode démonstration et tests. */
export class MemoryStorage implements StoragePort {
  header: VaultHeader | null = null;
  records = new Map<string, StoredRecord>();
  attempts: AttemptLog = { failures: [], blockedUntil: 0 };
  sync: SyncState = { cursor: 0, headerSeq: 0, headerTag: '', records: {} };
  rekey: PendingRekey | null = null;
  async readRekey() { return structuredClone(this.rekey); }
  async readSync() { return structuredClone(this.sync); }
  async writeSync(s: SyncState) { this.sync = structuredClone(s); }
  async readHeader() { return this.header; }
  async readAll() { return [...this.records.values()]; }
  async write(b: WriteBatch) {
    if (b.header) this.header = b.header;
    for (const r of b.put ?? []) this.records.set(r.key, r);
    for (const k of b.del ?? []) this.records.delete(k);
    if (b.sync) this.sync = structuredClone(b.sync);
    if (b.rekey !== undefined) this.rekey = b.rekey;
  }
  async readAttempts() { return this.attempts; }
  async writeAttempts(l: AttemptLog) { this.attempts = l; }
  async destroy() { this.header = null; this.rekey = null; await this.writeSync({ cursor: 0, headerSeq: 0, headerTag: '', records: {} }); this.records.clear(); this.attempts = { failures: [], blockedUntil: 0 }; }
}
