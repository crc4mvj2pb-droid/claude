import { mkdtemp, readFile, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error module JavaScript sans types
import { createKeyguardServer } from '../server/keyguard-server.mjs';
import { KeyguardError } from '../src/core/errors';
import { loadStrength } from '../src/core/security/strength';
import { newSyncToken, pair, pairingCode, remoteHeader, SyncEngine } from '../src/core/sync/engine';
import { rejoin, rekey, settle } from '../src/core/sync/rekey';
import { httpTransport, type SyncConfig, type SyncTransport } from '../src/core/sync/transport';
import { AccountService } from '../src/core/vault/accounts';
import { MemoryStorage } from '../src/core/vault/storage';
import { Vault } from '../src/core/vault/vault';
import { MASTER } from './helpers';

let dir: string, url: string, server: import('node:http').Server;
beforeAll(async () => {
  await loadStrength();
  dir = await mkdtemp(join(tmpdir(), 'kg-'));
  server = createKeyguardServer({ dataDir: dir, registrationKey: 'k', webRoot: null });
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { server.close(); await rm(dir, { recursive: true }); });

const input = { name: 'S', url: 'https://s.example/', username: 'u', category: 'other' as const, notes: '' };
const master = { type: 'master', password: MASTER } as const;
const wrap = (storage: MemoryStorage, vault: Vault) => ({
  storage, vault, service: new AccountService(vault),
  sync: () => new SyncEngine(vault, storage, httpTransport(vault.settings.sync!, vault.header.vaultId)).run(),
  get: (id: string) => vault.get('accounts', id)?.current.value,
});
async function start() {
  const s = new MemoryStorage(), { vault, recoveryCode } = await Vault.create(s, MASTER);
  const cfg: SyncConfig = { url, token: newSyncToken() };
  await httpTransport(cfg, vault.header.vaultId).create(await remoteHeader(vault), 'k');
  await vault.mutate(tx => { const x = tx.get('settings', 'settings'); x.sync = cfg; tx.put('settings', x); });
  const a = wrap(s, vault), { id } = await a.service.add({ ...input, password: 'secret-un' });
  await a.sync();
  const s2 = new MemoryStorage(); await pair(s2, pairingCode(cfg, vault.header.vaultId));
  return { a, b: wrap(s2, await Vault.unlock(s2, master)), id, cfg, recoveryCode, vid: vault.header.vaultId };
}
const code = (v: Vault) => pairingCode(v.settings.sync!, v.header.vaultId);
/** Coupe la réponse (`after`) ou la demande elle-même (`before`). */
const cut = (when: 'before' | 'after') => (cfg: SyncConfig, id: string): SyncTransport => {
  const t = httpTransport(cfg, id);
  return { ...t, rekey: async r => { if (when === 'after') await t.rekey(r); throw new KeyguardError('sync_unreachable'); } };
};

describe('changement de clé du coffre', () => {
  it('exclut l’appareil perdu et rend l’ancienne clé inutile', async () => {
    const { a, b, id, cfg, recoveryCode, vid } = await start();
    const old = structuredClone(a.storage.header!);
    const fresh = await rekey(a.vault, a.storage, MASTER);
    await a.service.update(id, { ...input, password: 'secret-deux' }); await a.sync();
    await expect(b.sync()).rejects.toMatchObject({ code: 'sync_refused' });
    expect(b.get(id)).toBe('secret-un'); // il garde ce qu'il avait, rien de plus
    const file = await readFile(join(dir, `${vid}.json`), 'utf8');
    for (const x of [cfg.token, a.vault.settings.sync!.token, 'secret-', ...Object.values(old.wraps).flatMap(w => (w ? [w.ct] : []))]) expect(file).not.toContain(x);
    // Avec l'ancienne clé, les nouveaux enregistrements sont illisibles.
    const thief = new MemoryStorage(); await thief.write({ header: old, put: await a.storage.readAll() });
    await expect(Vault.unlock(thief, master)).rejects.toThrow();
    // Le disque est entièrement sous la nouvelle clé.
    await expect(Vault.unlock(a.storage, { type: 'recovery', code: recoveryCode })).rejects.toMatchObject({ code: 'bad_credentials' });
    expect((await Vault.unlock(a.storage, { type: 'recovery', code: fresh })).get('accounts', id)!.current.value).toBe('secret-deux');
  });

  it('un appareil gardé revient avec ses changements non envoyés, et les suppressions tiennent', async () => {
    const { a, b, id } = await start();
    const gone = await a.service.add({ ...input, name: 'Fini', password: 'x' }); await a.sync(); await b.sync();
    await b.service.update(id, { ...input, password: 'hors-ligne' });
    const extra = await b.service.add({ ...input, name: 'Local', password: 'y' });
    await a.service.trash(gone.id); await a.service.purge(gone.id);
    await rekey(a.vault, a.storage, MASTER); await a.sync();
    await expect(rejoin(b.vault, code(a.vault), { type: 'master', password: 'faux' })).rejects.toMatchObject({ code: 'bad_credentials' });
    await rejoin(b.vault, code(a.vault), master); await b.sync(); await a.sync();
    for (const d of [a, b]) { expect([d.get(id), d.get(extra.id), d.get(gone.id)]).toEqual(['hors-ligne', 'y', undefined]); expect(d.vault.get('accounts', id)!.rotation.state).toBe('idle'); expect(d.vault.list('accounts').length).toBe(2); }
    expect((await Vault.unlock(b.storage, master)).get('accounts', id)!.current.value).toBe('hors-ligne');
  });

  it('réponse perdue : l’issue est demandée au serveur, pas devinée', async () => {
    const { a, id } = await start();
    // Appliqué, réponse perdue, serveur joignable : reconnu aussitôt.
    expect(await rekey(a.vault, a.storage, MASTER, cut('after'))).toMatch(/^[A-Z2-7-]{39}$/);
    await a.sync(); expect(a.storage.rekey).toBeNull();
    // Jamais arrivé : l'ancienne clé reste, et tout continue.
    const token = a.vault.settings.sync!.token;
    await expect(rekey(a.vault, a.storage, MASTER, cut('before'))).rejects.toMatchObject({ code: 'sync_unreachable' });
    expect([a.vault.settings.sync!.token, a.storage.rekey]).toEqual([token, null]);
    await a.service.update(id, { ...input, password: 'suite' }); await a.sync();
  });

  it('réseau coupé puis application fermée : repris au déverrouillage suivant', async () => {
    const { a, id } = await start();
    let dead = false;
    const make = (cfg: SyncConfig, vid: string): SyncTransport => {
      const t = httpTransport(cfg, vid), down = () => { if (dead) throw new KeyguardError('sync_unreachable'); };
      return { ...t, pull: async s => { down(); return t.pull(s); }, rekey: async r => { await t.rekey(r); dead = true; throw new KeyguardError('sync_unreachable'); } };
    };
    await expect(rekey(a.vault, a.storage, MASTER, make)).rejects.toMatchObject({ code: 'sync_unreachable' });
    expect(a.storage.rekey).not.toBeNull();
    expect(JSON.stringify(a.storage.rekey)).not.toContain(a.vault.settings.sync!.token);
    await a.service.update(id, { ...input, password: 'entre-temps' });
    const again = wrap(a.storage, await Vault.unlock(a.storage, master));
    expect(again.get(id)).toBe('entre-temps');
    await expect(settle(again.vault, a.storage, make)).rejects.toMatchObject({ code: 'sync_unreachable' }); // toujours coupé : on attend
    expect(a.storage.rekey).not.toBeNull();
    dead = false;
    const recovery = await settle(again.vault, a.storage, make);
    await again.sync();
    expect((await Vault.unlock(a.storage, { type: 'recovery', code: recovery! })).get('accounts', id)!.current.value).toBe('entre-temps');
    const s3 = new MemoryStorage(); await pair(s3, code(again.vault));
    expect((await Vault.unlock(s3, master)).get('accounts', id)!.current.value).toBe('entre-temps');
  });

  it('échec d’écriture locale : le coffre reste lisible sous une seule clé', async () => {
    const { a, id } = await start();
    const write = a.storage.write.bind(a.storage);
    a.storage.write = async b => { if (b.header) throw new Error('disque plein'); return write(b); };
    await expect(rekey(a.vault, a.storage, MASTER)).rejects.toThrow();
    a.storage.write = write;
    const v = await Vault.unlock(a.storage, master);
    expect(v.get('accounts', id)!.current.value).toBe('secret-un');
    expect(await settle(v, a.storage)).not.toBeNull(); // le serveur, lui, avait changé
    await wrap(a.storage, v).sync();
  });

  it('un autre appareil écrit pendant l’opération : rien n’est écrasé', async () => {
    const { a, b, id } = await start();
    let once = true;
    const make = (cfg: SyncConfig, vid: string): SyncTransport => {
      const t = httpTransport(cfg, vid);
      return { ...t, rekey: async r => { if (once) { once = false; await b.service.update(id, { ...input, password: 'juste-avant' }); await b.sync(); } return t.rekey(r); } };
    };
    await rekey(a.vault, a.storage, MASTER, make); await a.sync();
    expect(a.get(id)).toBe('juste-avant');
  });
});
