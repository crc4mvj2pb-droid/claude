import { mkdtemp, readdir, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error module JavaScript sans types
import { createApi } from '../server/api.mjs';
import { generatePassword, PRESETS } from '../src/core/generator';
import { ConnectorRegistry } from '../src/core/rotation/connector';
import { RotationEngine } from '../src/core/rotation/engine';
import { DAY } from '../src/core/security/analysis';
import { loadStrength } from '../src/core/security/strength';
import { newSyncToken, pair, pairingCode, remoteHeader, SyncEngine } from '../src/core/sync/engine';
import { httpTransport } from '../src/core/sync/transport';
import { AccountService } from '../src/core/vault/accounts';
import { secretsOf } from '../src/core/vault/guard';
import { MemoryStorage } from '../src/core/vault/storage';
import { Vault } from '../src/core/vault/vault';
import { fake, MASTER } from './helpers';
import { rawVault, syncServer } from './server';

let dir: string, url: string, server: import('node:http').Server;
const KEY = 'cle-enregistrement-de-test';
beforeAll(async () => {
  await loadStrength();
  dir = await mkdtemp(join(tmpdir(), 'kg-'));
  server = await syncServer({ dataDir: dir, registrationKey: KEY, webRoot: null });
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { server.close(); await rm(dir, { recursive: true }); });

async function devices(n: number, f = fake({ change: { status: 'accepted' }, applies: true })) {
  const clock = { now: Date.UTC(2026, 0, 1) };
  const cfg = { url, token: newSyncToken() };
  const wrap = (storage: MemoryStorage, vault: Vault, name: string) => {
    const engine = new RotationEngine(vault, new ConnectorRegistry().register(f.connector), { callTimeoutMs: 50, retryDelayMs: 1, deviceId: name });
    const transport = httpTransport(cfg, vault.header.vaultId);
    return { storage, vault, engine, service: new AccountService(vault), transport, sync: new SyncEngine(vault, storage, transport, id => engine.isRunning(id)) };
  };
  const s0 = new MemoryStorage();
  const { vault } = await Vault.create(s0, MASTER, () => clock.now);
  const first = wrap(s0, vault, 'd0');
  await first.transport.create(await remoteHeader(vault), KEY);
  const a = await first.service.add({ name: 'Service', url: 'https://s.example/', username: 'u', password: generatePassword(PRESETS.standard), category: 'other', notes: '', connectorId: 'fake' });
  f.state.live = a.current.value;
  await first.sync.run();
  const all = [first];
  for (let i = 1; i < n; i++) {
    const s = new MemoryStorage();
    await pair(s, pairingCode(cfg, vault.header.vaultId));
    all.push(wrap(s, await Vault.unlock(s, { type: 'master', password: MASTER }, () => clock.now), `d${i}`));
  }
  const get = (i: number) => all[i]!.vault.get('accounts', a.id)!;
  return { clock, cfg, all, id: a.id, get, f, input: { name: 'Service', url: 'https://s.example/', username: 'u', category: 'other' as const, notes: '' } };
}

describe('synchronisation', () => {
  it('appaire, propage dans les deux sens, supprime', async () => {
    const { all: [a, b], get, id, input } = await devices(2);
    expect(get(1).current.value).toBe(get(0).current.value);
    await b!.service.update(id, { ...input, name: 'Renommé', password: get(1).current.value });
    const extra = await b!.service.add({ ...input, name: 'Autre', password: 'x' });
    await b!.sync.run(); await a!.sync.run();
    expect(get(0).name).toBe('Renommé');
    await a!.service.trash(extra.id); await a!.service.purge(extra.id);
    await a!.sync.run(); await b!.sync.run();
    expect(b!.vault.get('accounts', extra.id)).toBeUndefined();
    expect(b!.vault.list('events').length).toBe(a!.vault.list('events').length);
  });

  it('le serveur ne stocke rien de lisible et refuse les inconnus', async () => {
    const { all: [a], get, cfg } = await devices(1);
    const vid = a!.vault.header.vaultId;
    const raw = await rawVault(dir, vid);
    for (const s of [get(0).current.value, MASTER, cfg.token, 's.example', '"Service"']) expect(raw).not.toContain(s);
    expect((await readdir(dir)).filter(f => f.endsWith('.tmp'))).toEqual([]);
    await expect(httpTransport({ url, token: newSyncToken() }, vid).pull(0)).rejects.toMatchObject({ code: 'sync_refused' });
    await expect(httpTransport(cfg, crypto.randomUUID()).create(await remoteHeader(a!.vault), 'mauvaise')).rejects.toMatchObject({ code: 'sync_refused' });
    await expect(httpTransport({ url: 'http://127.0.0.1:1', token: cfg.token }, vid).pull(0)).rejects.toMatchObject({ code: 'sync_unreachable' });
  });

  it('coffre trop gros pour le serveur : refus clair, version précédente intacte', async () => {
    const { all: [a], cfg } = await devices(1), id = a!.vault.header.vaultId, store = new Map<string, string>(), box = { load: async () => { const v = store.get(id); return v ? JSON.parse(v) as unknown : null; }, save: async (v: unknown) => { store.set(id, JSON.stringify(v)); }, remove: async () => { store.delete(id); } };
    const api = createApi({ store: { load: box.load, exclusive: (_: string, f: (b: typeof box) => unknown) => f(box) }, registrationKey: KEY, maxVault: 20_000 }), call = (method: string, action: string, input?: unknown) => api({ method, id, action, auth: `Bearer ${cfg.token}`, key: KEY, since: '0', body: async () => input });
    await call('POST', '', { header: await remoteHeader(a!.vault) }); const before = store.get(id);
    await expect(call('POST', 'changes', { changes: [{ key: 'accounts/a', baseSeq: 0, record: { key: 'accounts/a', collection: 'accounts', id: 'a', rev: 1, updatedAt: 1, iv: 'x', ct: 'x'.repeat(30_000) } }] })).rejects.toMatchObject({ status: 413 });
    expect(store.get(id)).toBe(before);
    await expect(httpTransport(cfg, id, async () => new Response('{}', { status: 413 })).pull(0)).rejects.toMatchObject({ code: 'sync_too_big' });
  });
  it('le journal reste borné et garde la dernière sauvegarde', async () => {
    const { all: [a] } = await devices(1), v = a!.vault;
    await v.mutate(tx => { tx.put('events', { id: 'save', at: 1, type: 'backup_exported' }); for (let i = 0; i < 1100; i++) tx.put('events', { id: `e${i}`, at: 1000 + i, type: 'unlock' }); });
    await a!.service.trimJournal(); const ids = v.list('events').map(e => e.id);
    expect(ids).toHaveLength(1001); expect(ids).toContain('save'); expect(ids).toContain('e1099'); expect(ids).not.toContain('e0');
  });
  it('écritures simultanées : aucune perdue, un seul gagnant par élément', async () => {
    const { all: [a], cfg } = await devices(1);
    const vid = a!.vault.header.vaultId, t = httpTransport(cfg, vid), rec = (id: string, n: number) => ({ key: `accounts/${id}`, collection: 'accounts' as const, id, rev: n, updatedAt: n, iv: 'aa', ct: `c${n}` });
    const same = await Promise.all(Array.from({ length: 12 }, (_, n) => t.push({ changes: [{ key: 'accounts/meme', baseSeq: 0, record: rec('meme', n) }] })));
    expect(same.filter(r => r.accepted.length === 1)).toHaveLength(1); expect(same.filter(r => r.conflicts.length === 1)).toHaveLength(11);
    await Promise.all(Array.from({ length: 12 }, (_, n) => t.push({ changes: [{ key: `accounts/e${n}`, baseSeq: 0, record: rec(`e${n}`, n) }] })));
    const { changes } = await t.pull(0); expect(changes.filter(c => /^accounts\/e\d+$/.test(c.key))).toHaveLength(12);
    expect(new Set(changes.map(c => c.seq)).size).toBe(changes.length);
    // Deux créations du même coffre au même instant : une seule réussit.
    const id = crypto.randomUUID(), h = { ...(await remoteHeader(a!.vault)) }; h.value = { ...h.value, vaultId: id };
    const made = await Promise.allSettled([1, 2, 3].map(() => httpTransport(cfg, id).create(h, KEY))); expect(made.filter(m => m.status === 'fulfilled')).toHaveLength(1);
  });

  it('un appareil en retard (simple favori) ne gêne pas une rotation prouvée ailleurs', async () => {
    const { all: [a, b], get, id, f, clock } = await devices(2);
    const old = get(1).current.value;
    clock.now += DAY;
    await a!.engine.rotate(id); await a!.sync.run();
    clock.now += 1000;
    await b!.service.toggleFavorite(id); await b!.sync.run(); await a!.sync.run();
    for (const i of [0, 1]) {
      expect(get(i).rotation.state).toBe('idle');
      expect(get(i).current.value).toBe(f.state.live);
      expect(get(i).history.map(h => h.value)).toEqual([old]);
    }
  });

  it('deux mots de passe saisis en parallèle : les deux restent, l’utilisateur tranche', async () => {
    const { all: [a, b], get, id, input, clock } = await devices(2);
    await a!.service.update(id, { ...input, password: 'depuis-a' }); clock.now += 5;
    await b!.service.update(id, { ...input, password: 'depuis-b' });
    await a!.sync.run(); await b!.sync.run(); await a!.sync.run();
    for (const i of [0, 1]) {
      expect(get(i).rotation).toMatchObject({ state: 'requires_action', reason: 'sync_conflict' });
      expect(new Set([get(i).current.value, get(i).candidate!.value])).toEqual(new Set(['depuis-a', 'depuis-b']));
    }
    await a!.engine.resolveByUser(id, [get(0).current, get(0).candidate!].find(s => s.value === 'depuis-a')!.id);
    await a!.sync.run(); await b!.sync.run();
    expect([get(1).current.value, get(1).candidate, get(1).rotation.state]).toEqual(['depuis-a', null, 'idle']);
  });

  it('mot de passe maître changé ailleurs : adopté ; en-tête forgé : refusé', async () => {
    const { all: [a, b] } = await devices(2);
    const next = generatePassword(PRESETS.strong);
    await a!.vault.changeMaster({ type: 'master', password: MASTER }, next);
    await a!.sync.run(); await b!.sync.run();
    await Vault.unlock(b!.storage, { type: 'master', password: next });
    await expect(Vault.unlock(b!.storage, { type: 'master', password: MASTER })).rejects.toThrow();
    const stranger = await Vault.create(new MemoryStorage(), 'autre mot de passe');
    const pull = a!.transport.pull.bind(a!.transport);
    a!.transport.pull = async s => { const r = await pull(s); return { ...r, header: { seq: 999, value: await remoteHeader(stranger.vault) } }; };
    await expect(a!.sync.run()).rejects.toMatchObject({ code: 'corrupted' });
    await Vault.unlock(a!.storage, { type: 'master', password: next });
  });

  it('serveur qui recule : refusé', async () => {
    const { all: [a] } = await devices(1);
    const pull = a!.transport.pull.bind(a!.transport);
    a!.transport.pull = async s => ({ ...(await pull(s)), seq: 1 });
    await expect(a!.sync.run()).rejects.toMatchObject({ code: 'sync_rollback' });
  });

  it('rotation menée par un autre appareil : pas déclarée interrompue avant dix minutes', async () => {
    let pushed: Promise<void> | undefined;
    const f = fake({ change: async () => { await pushed; return { status: 'accepted' }; }, applies: true });
    const { all: [a, b], get, id, clock } = await devices(2, f);
    f.state.onChange = () => { pushed = a!.sync.run(); };
    await a!.engine.rotate(id); await pushed;
    await b!.sync.run();
    expect(get(1).rotation.state).toBe('in_progress');
    expect(await b!.engine.recoverInterrupted()).toBe(0);
    clock.now += 11 * 60_000;
    expect(await b!.engine.recoverInterrupted()).toBe(1);
    await b!.sync.run(); await a!.sync.run(); await b!.sync.run();
    expect([get(1).rotation.state, get(1).current.value]).toEqual(['idle', f.state.live]); // la preuve de l'autre appareil l'emporte
  });

  /** Désordre organisé : quoi qu'il arrive, le mot de passe qui ouvre VRAIMENT le compte est connu de tous. */
  it.each(Array.from({ length: Number(process.env.KEYGUARD_SEEDS ?? 12) }, (_, i) => i + 1))('aucune perte sous un enchaînement aléatoire (graine %i)', async seed => {
    let x = seed * 2654435761 >>> 0;
    const rnd = (n: number) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
    const f = fake({ change: { status: 'accepted' }, applies: true });
    const { all, id, get, clock, input } = await devices(3, f);
    // Le service refuse un changement si le mot de passe présenté n'est plus le bon, comme un vrai site.
    f.connector.changePassword = async (_c, old, next) => {
      if (old !== f.state.live) return { status: 'rejected', code: 'bad_current_password' };
      const mode = rnd(4);
      if (mode === 0) return { status: 'accepted' };                       // ment
      if (mode === 1) return { status: 'unknown', code: 'network' };       // perdu, non appliqué
      f.state.live = next;                                                 // appliqué
      return mode === 2 ? { status: 'accepted' } : { status: 'unknown', code: 'network' };
    };
    f.connector.verify = async (_c, p) => (rnd(3) === 0 ? 'unknown' : p === f.state.live ? 'valid' : 'invalid');
    const ignore = () => undefined;
    for (let i = 0; i < 40; i++) {
      clock.now += 1 + rnd(1000);
      const d = all[rnd(3)]!, a = d.vault.get('accounts', id)!;
      switch (rnd(7)) {
        case 0: case 1: await d.engine.rotate(id).catch(ignore); break;
        case 2: await d.engine.recheck(id).catch(ignore); break;
        case 3: await d.service.toggleFavorite(id); break;
        case 4: await d.service.update(id, { ...input, name: `n${i}`, password: a.current.value }); break;
        case 5: await Promise.all([d.sync.run().catch(ignore), all[rnd(3)]!.engine.rotate(id).catch(ignore)]); break;
        default: await d.sync.run().catch(ignore);
      }
    }
    for (let k = 0; k < 3; k++) for (const d of all) { clock.now++; await d.sync.run(); }
    for (const i of [0, 1, 2]) {
      expect(secretsOf(get(i)).map(s => s.value)).toContain(f.state.live);
      expect(get(i)).toEqual(get(0));
    }
  });
});
