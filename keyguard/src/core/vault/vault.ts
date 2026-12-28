import { addPasskey, createKeyring, openJson, rewrapMaster, rewrapRecovery, sealJson, unlockKeyring, type Sealed, type UnlockMethod, type VaultHeader } from '../crypto/keyring';
import type { Bytes } from '../crypto/bytes';
import { uuid } from '../crypto/random';
import { KeyguardError } from '../errors';
import { PRESETS } from '../generator';
import type { Account, AuditEvent, CollectionName, Collections, EventType, Settings } from '../types';
import { follow, reconcile } from '../sync/merge';
import { assertNoCredentialLoss, isUnresolved } from './guard';
import type { StoragePort, StoredRecord, SyncState } from './storage';

type State = { [K in CollectionName]: Map<string, Collections[K]> };
const emptyState = (): State => ({
  accounts: new Map(), operations: new Map(), events: new Map(), notifications: new Map(), settings: new Map(), devices: new Map(), monitor: new Map(),
});

export const defaultSettings = (): Settings => ({
  id: 'settings',
  profile: { name: '', email: '' },
  theme: 'dark',
  autoLockMinutes: 5,
  clipboardClearSeconds: 30,
  notifications: { rotationSuccess: true, security: true, system: false },
  rotation: { defaultDays: 90, autoRun: true, keepHistory: false, generator: { ...PRESETS.strong } },
  totpSecret: null,
  sync: null,
  monitor: { everyDays: 0, emails: false, apiKey: null },
});

/** Vue transactionnelle : tout ou rien, sur disque comme en mémoire. */
export class Tx {
  readonly puts = new Map<string, { collection: CollectionName; value: { id: string } }>();
  readonly dels = new Map<string, { collection: CollectionName; id: string }>();
  constructor(private readonly state: State, readonly now: number) {}

  get<K extends CollectionName>(c: K, id: string): Collections[K] {
    const v = this.find(c, id);
    if (!v) throw new KeyguardError('not_found');
    return structuredClone(v);
  }
  private find<K extends CollectionName>(c: K, id: string): Collections[K] | undefined {
    const key = `${c}/${id}`;
    if (this.dels.has(key)) return undefined;
    return (this.puts.get(key)?.value as Collections[K] | undefined) ?? this.state[c].get(id);
  }
  put<K extends CollectionName>(c: K, value: Collections[K], opts: { confirmedSecretId?: string } = {}): void {
    if (c === 'accounts') {
      const before = this.find('accounts', value.id);
      if (before) assertNoCredentialLoss(before, value as Account, opts.confirmedSecretId);
    }
    const key = `${c}/${value.id}`;
    this.dels.delete(key);
    this.puts.set(key, { collection: c, value: structuredClone(value) });
  }
  delete(c: CollectionName, id: string): void {
    if (c === 'accounts') {
      const a = this.find('accounts', id);
      if (a && !a.deletedAt) throw new KeyguardError('credential_loss_prevented', 'Un compte passe d’abord par la corbeille');
    }
    this.puts.delete(`${c}/${id}`);
    this.dels.set(`${c}/${id}`, { collection: c, id });
  }
  event(type: EventType, extra: Partial<Pick<AuditEvent, 'accountId' | 'accountName' | 'detail' | 'at' | 'sample'>> = {}): void {
    this.put('events', { id: uuid(), at: this.now, type, ...extra });
  }
}

export class Vault {
  private state = emptyState();
  private revs = new Map<string, number>();
  private tags = new Map<string, string>();
  private updated = new Map<string, number>();
  private queue: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  version = 0;

  private constructor(
    private readonly storage: StoragePort,
    private header_: VaultHeader,
    private key: CryptoKey | null,
    readonly clock: () => number,
  ) {}

  static async create(storage: StoragePort, password: string, clock: () => number = Date.now) {
    if (await storage.readHeader()) throw new KeyguardError('vault_exists');
    const { header, key, recoveryCode } = await createKeyring(password, uuid(), clock());
    const vault = new Vault(storage, header, key, clock);
    // En-tête et premiers enregistrements partent dans la même transaction.
    await vault.mutate(tx => { tx.put('settings', defaultSettings()); tx.event('vault_created'); }, () => header);
    return { vault, recoveryCode };
  }

  static async unlock(storage: StoragePort, method: UnlockMethod, clock: () => number = Date.now): Promise<Vault> {
    const header = await storage.readHeader();
    if (!header) throw new KeyguardError('no_vault');
    const key = await unlockKeyring(header, method);
    const vault = new Vault(storage, header, key, clock);
    try {
      for (const r of await storage.readAll()) {
        const value = await openJson<{ id: string }>(key, r, vault.context(r));
        (vault.state[r.collection] as Map<string, unknown>).set(r.id, value);
        vault.revs.set(r.key, r.rev);
        vault.tags.set(r.key, r.iv);
        vault.updated.set(r.key, r.updatedAt);
      }
    } catch { throw new KeyguardError('corrupted'); }
    if (!vault.state.settings.has('settings')) throw new KeyguardError('corrupted');
    return vault;
  }

  /** Lie chaque chiffré à son coffre, son identité et sa version : un enregistrement déplacé ne se déchiffre pas. */
  private context(r: Pick<StoredRecord, 'collection' | 'id' | 'rev' | 'updatedAt'>) {
    return `keyguard/v1/record/${this.header_.vaultId}/${r.collection}/${r.id}/${r.rev}/${r.updatedAt}`;
  }

  get header() { return this.header_; }
  get locked() { return this.key === null; }
  get settings(): Settings { return this.state.settings.get('settings')!; }
  list<K extends CollectionName>(c: K): Collections[K][] { return [...this.state[c].values()] as Collections[K][]; }
  get<K extends CollectionName>(c: K, id: string): Collections[K] | undefined { return this.state[c].get(id) as Collections[K] | undefined; }

  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }

  /** Les mutations sont sérialisées ; la mémoire n'est mise à jour qu'après l'écriture durable. */
  mutate<T>(fn: (tx: Tx) => T, makeHeader?: (current: VaultHeader) => VaultHeader): Promise<T> {
    const run = this.queue.then(async () => {
      const key = this.key;
      if (!key) throw new KeyguardError('locked');
      const header = makeHeader?.(this.header_);
      const tx = new Tx(this.state, this.clock());
      const result = fn(tx);
      const put = await Promise.all([...tx.puts].map(async ([k, { collection, value }]): Promise<StoredRecord> => {
        const meta = { key: k, collection, id: value.id, rev: (this.revs.get(k) ?? 0) + 1, updatedAt: tx.now };
        return { ...meta, ...(await sealJson(key, value, this.context(meta))) };
      }));
      await this.storage.write({ ...(header && { header }), put, del: [...tx.dels.keys()] });
      if (header) this.header_ = header;
      for (const r of put) { this.revs.set(r.key, r.rev); this.tags.set(r.key, r.iv); this.updated.set(r.key, r.updatedAt); }
      for (const k of tx.dels.keys()) this.tags.delete(k);
      for (const { collection, value } of tx.puts.values()) (this.state[collection] as Map<string, unknown>).set(value.id, value);
      for (const { collection, id } of tx.dels.values()) this.state[collection].delete(id);
      this.version++;
      for (const l of this.listeners) l();
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  // --- Synchronisation --------------------------------------------------------------------------
  /** Identifie la version chiffrée d'un enregistrement (son IV, unique). undefined = absent. */
  tag(key: string) { return this.tags.get(key); }

  /**
   * Applique des versions venues d'un autre appareil, en une transaction.
   * `unchanged(key)` : l'appareil local n'a rien modifié depuis la dernière synchronisation.
   */
  applyRemote(changes: { key: string; record: StoredRecord | null }[], unchanged: (key: string) => boolean, isRotating: (id: string) => boolean): Promise<void> {
    const run = this.queue.then(async () => {
      const key = this.key;
      if (!key) throw new KeyguardError('locked');
      const verbatim: { r: StoredRecord; value: { id: string } }[] = [];
      const merged = new Tx(this.state, this.clock());
      const gone: { key: string; collection: CollectionName; id: string }[] = [];

      for (const c of changes) {
        const [collection, id] = c.key.split('/') as [CollectionName, string];
        const local = this.state[collection]?.get(id);
        if (collection === 'accounts' && isRotating(id)) throw new KeyguardError('rotation_running');
        if (!c.record) {
          if (local && unchanged(c.key)) gone.push({ key: c.key, collection, id });
          continue;
        }
        const r = c.record;
        if (r.key !== c.key || r.collection !== collection || r.id !== id || !this.state[collection]) throw new KeyguardError('corrupted');
        if (this.tags.get(c.key) === r.iv) continue;
        let value: { id: string };
        try { value = await openJson<{ id: string }>(key, r, this.context(r)); } catch { throw new KeyguardError('corrupted'); }
        const known = this.revs.get(c.key) ?? 0;
        // Version plus récente et rien de modifié ici : reprise telle quelle. Une vieille version rejouée passe par la fusion.
        const simple = !local || (unchanged(c.key) && r.rev > known);
        if (collection === 'accounts' && local) {
          const mine = local as Account, theirs = value as Account;
          const next = simple ? follow(mine, theirs) : theirs.updatedAt >= mine.updatedAt ? reconcile(theirs, mine) : reconcile(mine, theirs);
          if (next === theirs) verbatim.push({ r, value });
          else { this.revs.set(c.key, Math.max(known, r.rev)); merged.puts.set(c.key, { collection, value: next }); }
        } else if (simple) verbatim.push({ r, value });
        else if (r.updatedAt >= (this.updated.get(c.key) ?? 0)) verbatim.push({ r, value });
        else this.revs.set(c.key, Math.max(known, r.rev)); // la version locale, plus récente, sera renvoyée
      }

      const put = await Promise.all([...merged.puts].map(async ([k, { collection, value }]): Promise<StoredRecord> => {
        const meta = { key: k, collection, id: value.id, rev: (this.revs.get(k) ?? 0) + 1, updatedAt: merged.now };
        return { ...meta, ...(await sealJson(key, value, this.context(meta))) };
      }));
      if (!put.length && !verbatim.length && !gone.length) return;
      await this.storage.write({ put: [...put, ...verbatim.map(v => v.r)], del: gone.map(g => g.key) });
      for (const r of [...put, ...verbatim.map(v => v.r)]) { this.revs.set(r.key, r.rev); this.tags.set(r.key, r.iv); this.updated.set(r.key, r.updatedAt); }
      for (const { collection, value } of merged.puts.values()) (this.state[collection] as Map<string, unknown>).set(value.id, value);
      for (const { r, value } of verbatim) (this.state[r.collection] as Map<string, unknown>).set(r.id, value);
      for (const g of gone) { this.state[g.collection].delete(g.id); this.tags.delete(g.key); }
      this.version++;
      for (const l of this.listeners) l();
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private need(): CryptoKey { if (!this.key) throw new KeyguardError('locked'); return this.key; }
  sealHeader(h: VaultHeader): Promise<Sealed> { return sealJson(this.need(), h, `keyguard/v1/header/${h.vaultId}`); }
  /** Refuse un en-tête que le serveur aurait forgé : lui n'a pas la clé de coffre. */
  async openHeader(s: Sealed): Promise<VaultHeader> {
    try { return await openJson<VaultHeader>(this.need(), s, `keyguard/v1/header/${this.header_.vaultId}`); }
    catch { throw new KeyguardError('corrupted'); }
  }
  /** Mot de passe maître ou code changé sur un autre appareil. La passkey locale est conservée. */
  adoptHeader(h: VaultHeader, base: VaultHeader) { return this.mutate(() => undefined, c => ({ ...this.still(base, c, h), wraps: { ...h.wraps, passkey: c.wraps.passkey } })); }

  // --- Changement de clé (voir sync/rekey.ts) ------------------------------------------------------
  sealSecret(v: unknown, context: string) { return sealJson(this.need(), v, context); }
  openSecret<T>(s: Sealed, context: string) { return openJson<T>(this.need(), s, context); }

  /** Tout le coffre, rechiffré avec une autre clé. N'écrit rien. `ahead` : versions destinées au serveur. */
  private async seal(header: VaultHeader, key: CryptoKey, sync: Settings['sync'], ahead: 0 | 1): Promise<StoredRecord[]> {
    const out: Promise<StoredRecord>[] = [];
    for (const [collection, map] of Object.entries(this.state) as [CollectionName, Map<string, { id: string }>][]) for (const item of map.values()) {
      const k = `${collection}/${item.id}`;
      const value = collection === 'settings' ? { ...item, sync } : item;
      const meta = { key: k, collection, id: item.id, rev: (this.revs.get(k) ?? 0) + ahead, updatedAt: this.updated.get(k) ?? this.clock() };
      out.push(sealJson(key, value, `keyguard/v1/record/${header.vaultId}/${collection}/${item.id}/${meta.rev}/${meta.updatedAt}`).then(s => ({ ...meta, ...s })));
    }
    return Promise.all(out);
  }
  resealed(header: VaultHeader, key: CryptoKey, sync: Settings['sync']) {
    const run = this.queue.then(async () => { this.need(); return { records: await this.seal(header, key, sync, 1) }; });
    this.queue = run.catch(() => undefined);
    return run;
  }
  /**
   * Remplace la clé de coffre en une seule écriture : après une coupure, le disque est entièrement sous l'ancienne
   * ou entièrement sous la nouvelle. Ce qui n'avait pas été envoyé au serveur reste marqué comme à fusionner.
   */
  adoptKey(header: VaultHeader, key: CryptoKey, sync: Settings['sync']): Promise<void> {
    const run = this.queue.then(async () => {
      this.need();
      const before = await this.storage.readSync();
      const put = await this.seal(header, key, sync, 0);
      const st: SyncState = { cursor: 0, headerSeq: 0, headerTag: '', records: {} };
      if (sync) for (const r of put) { const known = before.records[r.key]; if (known && known.tag === this.tags.get(r.key)) st.records[r.key] = { seq: 0, tag: r.iv }; }
      const have = new Set(put.map(r => r.key));
      await this.storage.write({ header, put, del: (await this.storage.readAll()).map(r => r.key).filter(k => !have.has(k)), sync: st, rekey: null });
      this.header_ = header;
      this.key = key;
      for (const r of put) this.tags.set(r.key, r.iv);
      const s = this.state.settings.get('settings')!;
      this.state.settings.set('settings', { ...s, sync });
      this.version++;
      for (const l of this.listeners) l();
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Attend les écritures en cours, puis oublie la clé et toutes les données déchiffrées. */
  async lock(): Promise<void> {
    await this.queue;
    this.key = null;
    this.state = emptyState();
    this.listeners.clear();
  }

  // --- Clés -------------------------------------------------------------------------------------
  private keyWork: Promise<unknown> = Promise.resolve();
  /**
   * Un seul changement d'accès à la fois. Chacun repart de l'en-tête en vigueur : deux en parallèle s'écraseraient,
   * et un en-tête calculé avant un changement de clé protégerait une clé qui n'ouvre plus rien.
   */
  withKeys<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.keyWork.then(fn);
    this.keyWork = run.catch(() => undefined);
    return run;
  }
  private still(base: VaultHeader, current: VaultHeader, next: VaultHeader) {
    if (base !== current) throw new KeyguardError('keys_busy');
    return next;
  }
  private changeAccess<T>(type: EventType, make: (h: VaultHeader) => Promise<{ header: VaultHeader; out: T }>): Promise<T> {
    return this.withKeys(async () => {
      this.need();
      // Issue inconnue d'un changement de clé : l'en-tête en attente ignorerait cette modification.
      if (await this.storage.readRekey()) throw new KeyguardError('keys_busy');
      const base = this.header_, { header, out } = await make(base);
      await this.mutate(tx => tx.event(type), c => this.still(base, c, header));
      return out;
    });
  }
  changeMaster(proof: UnlockMethod, newPassword: string): Promise<void> {
    return this.changeAccess('master_changed', async h => ({ header: await rewrapMaster(h, proof, newPassword), out: undefined }));
  }
  renewRecovery(proof: UnlockMethod): Promise<string> {
    return this.changeAccess('recovery_renewed', async h => { const r = await rewrapRecovery(h, proof); return { header: r.header, out: r.recoveryCode }; });
  }
  enablePasskey(proof: UnlockMethod, passkey: { credentialId: string; prfSalt: string; prf: Bytes }): Promise<void> {
    return this.changeAccess('passkey_enabled', async h => ({ header: await addPasskey(h, proof, passkey), out: undefined }));
  }
  disablePasskey(): Promise<void> {
    return this.changeAccess('passkey_disabled', async h => ({ header: { ...h, wraps: { ...h.wraps, passkey: null } }, out: undefined }));
  }
  /** Vérifie une identité sans changer l'état (opérations sensibles). */
  async prove(proof: UnlockMethod): Promise<void> { await unlockKeyring(this.header_, proof); }

  updateSettings(patch: (s: Settings) => void) {
    return this.mutate(tx => { const s = tx.get('settings', 'settings'); patch(s); tx.put('settings', s); });
  }
}

/** Garde-fou partagé : on ne touche pas à un mot de passe dont la rotation n'est pas résolue. */
export function assertResolved(a: Account) {
  if (isUnresolved(a)) throw new KeyguardError('unresolved_rotation');
}
