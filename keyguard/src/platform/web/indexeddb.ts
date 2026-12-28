import type { VaultHeader } from '../../core/crypto/keyring';
import type { AttemptLog, PendingRekey, StoragePort, StoredRecord, SyncState, WriteBatch } from '../../core/vault/storage';

const wrap = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });

export class IndexedDbStorage implements StoragePort {
  private db: Promise<IDBDatabase> | null = null;
  constructor(private readonly name = 'keyguard') {}

  private open() {
    this.db ??= new Promise<IDBDatabase>((ok, ko) => {
      const r = indexedDB.open(this.name, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('meta'); r.result.createObjectStore('records', { keyPath: 'key' }); };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
    return this.db;
  }

  async readHeader() { return (await wrap((await this.open()).transaction('meta').objectStore('meta').get('header')) as VaultHeader | undefined) ?? null; }
  async readAll() { return await wrap((await this.open()).transaction('records').objectStore('records').getAll()) as StoredRecord[]; }

  /** `strict` : la promesse n'aboutit qu'une fois les données réellement écrites sur le disque. */
  private async tx(stores: string[], fn: (t: IDBTransaction) => void): Promise<void> {
    const db = await this.open();
    await new Promise<void>((ok, ko) => {
      const t = db.transaction(stores, 'readwrite', { durability: 'strict' });
      t.oncomplete = () => ok();
      t.onerror = t.onabort = () => ko(t.error);
      fn(t);
    });
  }

  write(b: WriteBatch) {
    return this.tx(['meta', 'records'], t => {
      if (b.header) t.objectStore('meta').put(b.header, 'header');
      if (b.sync) t.objectStore('meta').put(b.sync, 'sync');
      if (b.rekey === null) t.objectStore('meta').delete('rekey'); else if (b.rekey) t.objectStore('meta').put(b.rekey, 'rekey');
      const s = t.objectStore('records');
      for (const r of b.put ?? []) s.put(r);
      for (const k of b.del ?? []) s.delete(k);
    });
  }

  async readAttempts() {
    const v = await wrap((await this.open()).transaction('meta').objectStore('meta').get('attempts')) as AttemptLog | undefined;
    return v ?? { failures: [], blockedUntil: 0 };
  }
  writeAttempts(l: AttemptLog) { return this.tx(['meta'], t => { t.objectStore('meta').put(l, 'attempts'); }); }
  async readRekey() { return (await wrap((await this.open()).transaction('meta').objectStore('meta').get('rekey')) as PendingRekey | undefined) ?? null; }
  async readSync() {
    const v = await wrap((await this.open()).transaction('meta').objectStore('meta').get('sync')) as SyncState | undefined;
    return v ?? { cursor: 0, headerSeq: 0, headerTag: '', records: {} };
  }
  writeSync(s: SyncState) { return this.tx(['meta'], t => { t.objectStore('meta').put(s, 'sync'); }); }
  destroy() { return this.tx(['meta', 'records'], t => { t.objectStore('meta').clear(); t.objectStore('records').clear(); }); }
}
