import { addPasskey, createKeyring, openJson, rewrapMaster, rewrapRecovery, sealJson, unlockKeyring, type UnlockMethod, type VaultHeader } from '../crypto/keyring';
import type { Bytes } from '../crypto/bytes';
import { uuid } from '../crypto/random';
import { KeyguardError } from '../errors';
import { PRESETS } from '../generator';
import type { Account, AuditEvent, CollectionName, Collections, EventType, Settings } from '../types';
import { assertNoCredentialLoss, isUnresolved } from './guard';
import type { StoragePort, StoredRecord } from './storage';

type State = { [K in CollectionName]: Map<string, Collections[K]> };
const emptyState = (): State => ({
  accounts: new Map(), operations: new Map(), events: new Map(), notifications: new Map(), settings: new Map(), devices: new Map(),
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
    await vault.mutate(tx => { tx.put('settings', defaultSettings()); tx.event('vault_created'); }, header);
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
  mutate<T>(fn: (tx: Tx) => T, header?: VaultHeader): Promise<T> {
    const run = this.queue.then(async () => {
      const key = this.key;
      if (!key) throw new KeyguardError('locked');
      const tx = new Tx(this.state, this.clock());
      const result = fn(tx);
      const put = await Promise.all([...tx.puts].map(async ([k, { collection, value }]): Promise<StoredRecord> => {
        const meta = { key: k, collection, id: value.id, rev: (this.revs.get(k) ?? 0) + 1, updatedAt: tx.now };
        return { ...meta, ...(await sealJson(key, value, this.context(meta))) };
      }));
      await this.storage.write({ ...(header && { header }), put, del: [...tx.dels.keys()] });
      if (header) this.header_ = header;
      for (const r of put) this.revs.set(r.key, r.rev);
      for (const { collection, value } of tx.puts.values()) (this.state[collection] as Map<string, unknown>).set(value.id, value);
      for (const { collection, id } of tx.dels.values()) this.state[collection].delete(id);
      this.version++;
      for (const l of this.listeners) l();
      return result;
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
  async changeMaster(proof: UnlockMethod, newPassword: string) {
    const h = await rewrapMaster(this.header_, proof, newPassword);
    await this.mutate(tx => tx.event('master_changed'), h);
  }
  async renewRecovery(proof: UnlockMethod): Promise<string> {
    const { header, recoveryCode } = await rewrapRecovery(this.header_, proof);
    await this.mutate(tx => tx.event('recovery_renewed'), header);
    return recoveryCode;
  }
  async enablePasskey(proof: UnlockMethod, passkey: { credentialId: string; prfSalt: string; prf: Bytes }) {
    const h = await addPasskey(this.header_, proof, passkey);
    await this.mutate(tx => tx.event('passkey_enabled'), h);
  }
  async disablePasskey() {
    await this.mutate(tx => tx.event('passkey_disabled'), { ...this.header_, wraps: { ...this.header_.wraps, passkey: null } });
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
