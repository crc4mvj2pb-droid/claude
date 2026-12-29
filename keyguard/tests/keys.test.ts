import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newSyncToken, remoteHeader } from '../src/core/sync/engine';
import { rekey, settle } from '../src/core/sync/rekey';
import { httpTransport, type SyncConfig, type SyncTransport } from '../src/core/sync/transport';
import { KeyguardError } from '../src/core/errors';
import { exportBackup, importBackup } from '../src/core/vault/backup';
import { MemoryStorage } from '../src/core/vault/storage';
import { Vault } from '../src/core/vault/vault';
import { generatePassword, PRESETS } from '../src/core/generator';
import { MASTER } from './helpers';
import { DB, syncServer } from './server';

const master = { type: 'master', password: MASTER } as const;
const fresh = async () => { const s = new MemoryStorage(); return { s, ...(await Vault.create(s, MASTER)) }; };
const opens = (s: MemoryStorage, m: Parameters<typeof Vault.unlock>[1]) => Vault.unlock(s, m).then(() => true, () => false);

describe('changements d’accès simultanés', () => {
  it('mot de passe maître et code de récupération : les deux annoncés fonctionnent', async () => {
    const { s, vault } = await fresh(), next = generatePassword(PRESETS.strong);
    const [, code] = await Promise.all([vault.changeMaster(master, next), vault.renewRecovery(master).catch(() => null)]);
    expect(await opens(s, { type: 'master', password: next })).toBe(true);
    if (code) expect(await opens(s, { type: 'recovery', code })).toBe(true);
  });

  it('changement de clé et mot de passe maître : le coffre s’ouvre toujours, avec ce qui a été annoncé', async () => {
    const { s, vault } = await fresh(), next = generatePassword(PRESETS.strong);
    const change = vault.changeMaster(master, next).then(() => true, () => false);
    const [changed, code] = await Promise.all([change, rekey(vault, s, MASTER).catch(() => null)]);
    expect(await opens(s, { type: 'master', password: changed ? next : MASTER })).toBe(true);
    if (code) expect(await opens(s, { type: 'recovery', code })).toBe(true);
  });

  it('changement de clé en attente du serveur : les accès ne bougent pas d’ici là', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kg-')), server = await syncServer({ dataDir: dir, registrationKey: 'cle-de-test-locale', webRoot: null });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const { s, vault } = await fresh(), cfg: SyncConfig = { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: newSyncToken() };
    await httpTransport(cfg, vault.header.vaultId).create(await remoteHeader(vault), 'cle-de-test-locale');
    await vault.mutate(tx => { const x = tx.get('settings', 'settings'); x.sync = cfg; tx.put('settings', x); });
    let dead = false;
    const make = (c: SyncConfig, id: string): SyncTransport => {
      const t = httpTransport(c, id);
      return { ...t, pull: async n => { if (dead) throw new KeyguardError('sync_unreachable'); return t.pull(n); }, rekey: async r => { await t.rekey(r); dead = true; throw new KeyguardError('sync_unreachable'); } };
    };
    await expect(rekey(vault, s, MASTER, make)).rejects.toThrow();
    await expect(vault.changeMaster(master, 'nouveau-mot-de-passe-maitre')).rejects.toMatchObject({ code: 'keys_busy' });
    await expect(vault.renewRecovery(master)).rejects.toMatchObject({ code: 'keys_busy' });
    dead = false;
    expect(await settle(vault, s, make)).not.toBeNull();
    expect(await opens(s, master)).toBe(true);
    await vault.changeMaster(master, 'nouveau-mot-de-passe-maitre');
    server.close(); await rm(dir, { recursive: true });
  });

  it('sauvegarde prise pendant un changement de clé : elle s’ouvre', async () => {
    const { s, vault } = await fresh();
    const readAll = s.readAll.bind(s);
    let once = true;
    s.readAll = async () => { if (once) { once = false; await rekey(vault, s, MASTER); } return readAll(); };
    const text = await exportBackup(s, 0), other = new MemoryStorage();
    await importBackup(other, text);
    expect(await opens(other, master)).toBe(true);
  });
});

// Netlify reçoit la demande entière, 6 Mo au plus, avant d'appeler la fonction.
it.skipIf(DB)('serveur : un inconnu est refusé avant d’avoir envoyé ses données', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kg-')), server = await syncServer({ dataDir: dir, registrationKey: 'cle-de-test-locale', webRoot: null });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  for (const path of ['/changes', '/rekey', '']) {
    const c = connect((server.address() as AddressInfo).port, '127.0.0.1');
    c.write(`POST /api/v1/vaults/${crypto.randomUUID()}${path} HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${'x'.repeat(30)}\r\nContent-Length: 20000000\r\n\r\n{`);
    const first = await Promise.race([once(c, 'data').then(([d]) => String(d).split('\r\n')[0]), new Promise(ok => setTimeout(() => ok('attend les données'), 1500))]);
    c.destroy();
    expect(first).toMatch(/40[13]/);
  }
  server.closeAllConnections(); server.close(); await rm(dir, { recursive: true });
});
