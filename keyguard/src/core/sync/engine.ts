/**
 * Synchronisation chiffrée de bout en bout, hors ligne d'abord.
 * Chaque envoi indique la version serveur sur laquelle il s'appuie ; en cas d'écart le serveur refuse,
 * l'appareil récupère, fusionne en clair chez lui, puis renvoie. Le serveur n'arbitre jamais.
 */
import { fromB64, fromUtf8, toB64, utf8 } from '../crypto/bytes';
import { randomBytes } from '../crypto/random';
import type { VaultHeader } from '../crypto/keyring';
import { KeyguardError } from '../errors';
import type { StoragePort, SyncState } from '../vault/storage';
import type { Vault } from '../vault/vault';
import { httpTransport, syncOrigin, type PushRequest, type RemoteHeader, type SyncConfig, type SyncTransport } from './transport';

export const emptySync = (): SyncState => ({ cursor: 0, headerSeq: 0, headerTag: '', records: {} });
export const newSyncToken = () => toB64(randomBytes(32));

/** La passkey appartient à un appareil : elle ne voyage pas. */
export const portable = (h: VaultHeader): VaultHeader => ({ ...h, wraps: { ...h.wraps, passkey: null } });
const headerTag = (h: VaultHeader) => `${h.wraps.master.iv}/${h.wraps.recovery.iv}`;
export const remoteHeader = async (v: Vault): Promise<RemoteHeader> => ({ value: portable(v.header), sealed: await v.sealHeader(portable(v.header)) });

export class SyncEngine {
  private current: Promise<void> | null = null;
  constructor(
    private readonly vault: Vault, private readonly storage: StoragePort, private readonly transport: SyncTransport,
    private readonly isRotating: (accountId: string) => boolean = () => false,
  ) {}

  /** Les appels simultanés partagent la même passe. */
  run(): Promise<void> {
    this.current ??= this.loop().finally(() => { this.current = null; });
    return this.current;
  }

  private async loop() {
    for (let i = 0; i < 6; i++) {
      await this.pull();
      if (await this.push()) return;
    }
    throw new KeyguardError('sync_unreachable');
  }

  private async pull() {
    const st = await this.storage.readSync();
    const r = await this.transport.pull(st.cursor);
    // Un serveur restauré ou malveillant qui « recule » ferait disparaître des changements déjà vus.
    const seen = Math.max(st.cursor, st.headerSeq, ...Object.values(st.records).map(k => k.seq));
    if (r.seq < seen) throw new KeyguardError('sync_rollback');

    if (r.header.seq !== st.headerSeq) {
      const base = this.vault.header, mine = headerTag(base);
      const h = await this.vault.openHeader(r.header.value.sealed);
      if (headerTag(h) !== mine && (st.headerTag === mine || !st.headerTag)) await this.vault.adoptHeader(h, base);
      st.headerSeq = r.header.seq;
      st.headerTag = headerTag(h);
    }
    const unchanged = (key: string) => {
      const known = st.records[key];
      return known ? this.vault.tag(key) === known.tag : this.vault.tag(key) === undefined;
    };
    // Nos propres envois nous reviennent : ce n'est pas la version d'un autre appareil, il n'y a rien à fusionner.
    const news = r.changes.filter(c => !(c.record && st.records[c.key]?.tag === c.record.iv));
    await this.vault.applyRemote(news.map(c => ({ key: c.key, record: c.record })), unchanged, this.isRotating);
    for (const c of news) {
      if (c.record) st.records[c.key] = { seq: c.seq, tag: c.record.iv };
      else if (this.vault.tag(c.key) === undefined) delete st.records[c.key];
      else st.records[c.key] = { seq: c.seq, tag: '' }; // supprimé ailleurs mais modifié ici : on le renverra
    }
    st.cursor = r.seq;
    await this.storage.writeSync(st);
  }

  /** true quand tout est à jour. */
  private async push(): Promise<boolean> {
    const st = await this.storage.readSync();
    const req: PushRequest = { changes: [] };
    const sent = new Map<string, string | null>();
    for (const r of await this.storage.readAll()) {
      const known = st.records[r.key];
      if (known?.tag === r.iv) continue;
      req.changes.push({ key: r.key, baseSeq: known?.seq ?? 0, record: r });
      sent.set(r.key, r.iv);
    }
    for (const [key, { seq }] of Object.entries(st.records)) {
      if (this.vault.tag(key) === undefined && !sent.has(key)) { req.changes.push({ key, baseSeq: seq, record: null }); sent.set(key, null); }
    }
    const header = this.vault.header;
    if (st.headerTag !== headerTag(header)) req.header = { baseSeq: st.headerSeq, value: await remoteHeader(this.vault) };
    if (!req.changes.length && !req.header) return true;

    const res = await this.transport.push(req);
    for (const a of res.accepted) {
      const tag = sent.get(a.key);
      if (tag === undefined) continue;
      if (tag === null) delete st.records[a.key]; else st.records[a.key] = { seq: a.seq, tag };
    }
    if (req.header && res.headerSeq !== null) { st.headerSeq = res.headerSeq; st.headerTag = headerTag(header); }
    // Le curseur ne bouge pas : la prochaine lecture confirme ce que le serveur a réellement retenu.
    await this.storage.writeSync(st);
    return res.conflicts.length === 0 && !(req.header && res.headerSeq === null);
  }
}

// --- Appairage ------------------------------------------------------------------------------------
const PREFIX = 'kgpair1.';
/** Donne accès aux données CHIFFRÉES seulement ; le mot de passe maître reste demandé sur le nouvel appareil. */
export const pairingCode = (cfg: SyncConfig, vaultId: string) => PREFIX + toB64(utf8(JSON.stringify([cfg.url, vaultId, cfg.token])));

export function parsePairing(code: string): { cfg: SyncConfig; id: string } {
  try {
    const clean = code.replace(/\s/g, '');
    if (!clean.startsWith(PREFIX)) throw new Error();
    const p = JSON.parse(fromUtf8(fromB64(clean.slice(PREFIX.length)))) as unknown[];
    const url = syncOrigin(String(p[0])), id = p[1], token = p[2];
    if (!url || typeof token !== 'string' || typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) throw new Error();
    return { cfg: { url, token }, id };
  } catch { throw new KeyguardError('invalid_pairing'); }
}

export async function pair(storage: StoragePort, code: string, makeTransport = httpTransport): Promise<void> {
  if (await storage.readHeader()) throw new KeyguardError('vault_exists');
  const { cfg, id } = parsePairing(code);
  const r = await makeTransport(cfg, id).pull(0);
  if (r.header.value.value.vaultId !== id) throw new KeyguardError('invalid_pairing');
  const records = r.changes.filter(c => c.record !== null);
  await storage.write({ header: portable(r.header.value.value), put: records.map(c => c.record!) });
  await storage.writeSync({
    cursor: r.seq, headerSeq: r.header.seq, headerTag: headerTag(r.header.value.value),
    records: Object.fromEntries(records.map(c => [c.key, { seq: c.seq, tag: c.record!.iv }])),
  });
}
