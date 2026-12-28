import { beforeAll, describe, expect, it } from 'vitest';
import { DemoServiceHub, type Behavior } from '../src/core/demo/services';
import { seedDemo } from '../src/core/demo/seed';
import { RotationEngine } from '../src/core/rotation/engine';
import { Scheduler } from '../src/core/rotation/scheduler';
import { analyzeVault, DAY } from '../src/core/security/analysis';
import { HibpPasswords } from '../src/core/security/breach';
import { loadStrength } from '../src/core/security/strength';
import { normalizeUrl } from '../src/core/vault/accounts';
import { Vault } from '../src/core/vault/vault';
import { fake, MASTER, setup } from './helpers';

beforeAll(loadStrength);
const never = () => new Promise<never>(() => {});

async function scenario(o: Parameters<typeof fake>[0]) {
  const f = fake(o);
  const s = await setup([f.connector]);
  const before = await s.add();
  f.state.live = before.current.value;
  const status = await s.engine.rotate(before.id);
  return { ...s, f, before, status, after: s.vault.get('accounts', before.id)! };
}

describe('scénario 1 : réussite', () => {
  it('le nouveau devient principal, l’ancien est retiré', async () => {
    const { status, after, before, f, vault } = await scenario({ change: { status: 'accepted' }, applies: true });
    expect(status).toBe('success');
    expect(after.current.value).toBe(f.state.live);
    expect(after.current.verifiedBy).toBe('connector');
    expect(after.candidate).toBeNull();
    expect(JSON.stringify(after)).not.toContain(before.current.value);
    expect(vault.list('operations')[0]!.steps.every(s => s.status === 'done')).toBe(true);
  });
  it('garde l’ancien si l’historique est activé', async () => {
    const f = fake({ change: { status: 'accepted' }, applies: true });
    const s = await setup([f.connector]);
    await s.vault.updateSettings(x => { x.rotation.keepHistory = true; });
    const a = await s.add(); f.state.live = a.current.value;
    await s.engine.rotate(a.id);
    expect(s.vault.get('accounts', a.id)!.history[0]!.value).toBe(a.current.value);
  });
  it('réponse perdue mais nouveau mot de passe vérifié : réussite', async () => {
    expect((await scenario({ change: never, applies: true })).status).toBe('success');
  });
});

describe('scénario 2 : incertain', () => {
  it('garde les deux, gèle le planning, prévient', async () => {
    const { status, after, before, f, vault, engine, service, clock } = await scenario({ change: never, applies: true, verify: 'unknown' });
    expect(status).toBe('requires_action');
    expect(after.current.value).toBe(before.current.value);
    expect(after.candidate!.value).toBe(f.state.seen[0]);
    expect(vault.list('notifications').map(n => n.kind)).toEqual(['rotation_uncertain']);
    await service.setSchedule(before.id, true, 30);
    clock.now += 400 * DAY;
    await new Scheduler(vault, engine).tick();
    expect(f.state.seen).toHaveLength(1);
    await expect(engine.rotate(before.id)).rejects.toMatchObject({ code: 'unresolved_rotation' });
    await expect(service.update(before.id, { name: 'x', url: '', username: '', password: 'autre', category: 'other', notes: '' })).rejects.toMatchObject({ code: 'unresolved_rotation' });
    await service.trash(before.id);
    await expect(service.purge(before.id)).rejects.toMatchObject({ code: 'unresolved_rotation' });
  });
  it('« accepté » puis vérification impossible n’est PAS une réussite', async () => {
    expect((await scenario({ change: { status: 'accepted' }, applies: true, verify: 'unknown' })).status).toBe('requires_action');
  });
  it('un connecteur qui plante ne perd rien', async () => {
    const { status, after } = await scenario({ change: () => Promise.reject(new Error('boum')), verify: () => Promise.reject(new Error('boum')) });
    expect(status).toBe('requires_action');
    expect(after.candidate).not.toBeNull();
  });
  it('résolution : nouvelle vérification, puis choix de l’utilisateur', async () => {
    const a = await scenario({ change: never, applies: true, verify: 'unknown' });
    expect(await a.engine.recheck(a.before.id)).toBe('unknown');
    delete a.f.options.verify;
    expect(await a.engine.recheck(a.before.id)).toBe('new');
    expect(a.vault.get('accounts', a.before.id)!.current.value).toBe(a.f.state.live);

    const b = await scenario({ change: never, verify: 'unknown' });
    expect(await b.engine.resolveByUser(b.before.id, b.after.current.id)).toBe('old');
    const r = b.vault.get('accounts', b.before.id)!;
    expect([r.current.value, r.candidate, r.current.verifiedBy, r.rotation.state]).toEqual([b.before.current.value, null, 'user', 'idle']);
  });
  it('2FA exigée : on s’arrête', async () => {
    const { status, after } = await scenario({ change: { status: 'user_action', code: 'mfa_required' } });
    expect([status, after.rotation.reason]).toEqual(['requires_action', 'mfa_required']);
  });
});

describe('scénario 3 : échec', () => {
  it('service qui ment (accepte sans appliquer) : détecté', async () => {
    const { status, after, before, vault } = await scenario({ change: { status: 'accepted' } });
    expect(status).toBe('failed');
    expect(after.rotation.reason).toBe('change_not_applied');
    expect(after.current.value).toBe(before.current.value);
    expect(after.current.verifiedAt).not.toBeNull();
    expect(after.candidate).not.toBeNull();
    expect(vault.list('operations')[0]!.status).toBe('failed');
  });
  it('nouvel essai : les candidats précédents restent jusqu’à confirmation', async () => {
    const { engine, vault, before, f } = await scenario({ change: { status: 'rejected', code: 'policy_rejected' } });
    await engine.rotate(before.id);
    const a = vault.get('accounts', before.id)!;
    expect(a.quarantine.map(q => q.value)).toEqual([f.state.seen[0]]);
    f.options.applies = true; f.options.change = { status: 'accepted' };
    expect(await engine.rotate(before.id)).toBe('success');
    expect(vault.get('accounts', before.id)!.quarantine).toEqual([]);
  });
});

describe('garanties', () => {
  it('le candidat est durable avant l’appel au service', async () => {
    const f = fake({ change: { status: 'accepted' }, applies: true });
    const s = await setup([f.connector]);
    const a = await s.add(); f.state.live = a.current.value;
    let snapshot: Awaited<ReturnType<typeof s.storage.readAll>> = [];
    f.state.onChange = () => { snapshot = [...s.storage.records.values()]; };
    await s.engine.rotate(a.id);
    // On simule une coupure à cet instant précis, puis une réouverture.
    s.storage.records = new Map(snapshot.map(r => [r.key, r]));
    const v = await Vault.unlock(s.storage, { type: 'master', password: MASTER });
    const e = new RotationEngine(v, s.registry);
    expect(await e.recoverInterrupted()).toBe(1);
    const x = v.get('accounts', a.id)!;
    expect([x.rotation.state, x.rotation.reason]).toEqual(['requires_action', 'interrupted']);
    expect([x.current.value, x.candidate!.value]).toEqual([a.current.value, f.state.seen[0]]);
    expect(await e.recheck(a.id)).toBe('new');
  });
  it('le garde refuse toute écriture qui perdrait un secret', async () => {
    const { vault, before } = await scenario({ change: never, verify: 'unknown' });
    const attempt = (f: (a: NonNullable<ReturnType<typeof vault.get<'accounts'>>>) => void, confirmedSecretId?: string) =>
      vault.mutate(tx => { const a = tx.get('accounts', before.id); f(a); tx.put('accounts', a, { confirmedSecretId }); });
    const code = { code: 'credential_loss_prevented' };
    await expect(attempt(a => { a.candidate = null; })).rejects.toMatchObject(code);
    await expect(attempt(a => { a.current = a.candidate!; a.candidate = null; })).rejects.toMatchObject(code);
    await expect(attempt(a => { a.current.value = 'x'; })).rejects.toMatchObject(code);
    const cand = vault.get('accounts', before.id)!.candidate!.id;
    await expect(attempt(a => { a.current = a.candidate!; a.candidate = null; }, cand)).rejects.toMatchObject(code); // non vérifié
    await expect(vault.mutate(tx => tx.delete('accounts', before.id))).rejects.toMatchObject(code);
  });
  it('aucun secret dans les opérations, événements et notifications', async () => {
    for (const o of [{ change: { status: 'accepted' as const }, applies: true }, { change: never, verify: 'unknown' as const }, { change: { status: 'accepted' as const } }]) {
      const { vault, before, f } = await scenario(o);
      const logs = JSON.stringify([vault.list('operations'), vault.list('events'), vault.list('notifications')]);
      for (const p of [before.current.value, ...f.state.seen]) expect(logs).not.toContain(p);
    }
  });
  it('pas de double rotation, et arrêt propre', async () => {
    const f = fake({ change: { status: 'accepted' }, applies: true });
    const s = await setup([f.connector]);
    const a = await s.add(); f.state.live = a.current.value;
    const p = s.engine.rotate(a.id);
    await expect(s.engine.rotate(a.id)).rejects.toMatchObject({ code: 'rotation_running' });
    await s.engine.stop();
    expect(await p).toBe('success');
    await expect(s.engine.rotate(a.id)).rejects.toMatchObject({ code: 'locked' });
  });
  it('service sans connecteur : procédure guidée, confirmée par l’utilisateur', async () => {
    const s = await setup();
    const a = await s.add('manual');
    expect(await s.engine.rotate(a.id)).toBe('requires_action');
    const cand = s.vault.get('accounts', a.id)!.candidate!;
    expect(await s.engine.resolveByUser(a.id, cand.id)).toBe('new');
    expect(s.vault.list('operations')[0]).toMatchObject({ status: 'success', confirmedBy: 'user' });
  });
});

describe('planificateur', () => {
  it('lance à l’échéance, reprogramme, respecte le mode « signaler »', async () => {
    const f = fake({ change: { status: 'accepted' }, applies: true });
    const s = await setup([f.connector]);
    const a = await s.add(); f.state.live = a.current.value;
    await s.service.setSchedule(a.id, true, 30);
    const sched = new Scheduler(s.vault, s.engine);
    s.clock.now += 29 * DAY; await sched.tick(); expect(f.state.seen).toHaveLength(0);
    s.clock.now += DAY; await sched.tick(); expect(f.state.seen).toHaveLength(1);
    expect(s.vault.get('accounts', a.id)!.rotation.nextAt).toBe(s.clock.now + 30 * DAY);
    await s.vault.updateSettings(x => { x.rotation.autoRun = false; });
    s.clock.now += 30 * DAY; await sched.tick(); await sched.tick();
    expect(f.state.seen).toHaveLength(1);
    expect(s.vault.list('notifications').filter(n => n.kind === 'rotation_due')).toHaveLength(1);
  });
});

describe('démonstration', () => {
  it('chaque comportement simulé mène au bon scénario', async () => {
    const s = await setup();
    const hub = new DemoServiceHub(0, () => s.clock.now);
    s.registry.register(hub.connector());
    const expected: Record<Behavior, string> = { normal: 'success', lost_applied: 'requires_action', lost_not_applied: 'requires_action', rejects: 'failed', silent: 'failed', mfa: 'requires_action' };
    for (const [b, want] of Object.entries(expected) as [Behavior, string][]) {
      const a = await s.add('demo');
      await hub.register(a.id, a.current.value, b);
      expect([b, await s.engine.rotate(a.id)]).toEqual([b, want]);
      s.clock.now += 60_000;
      if (b.startsWith('lost')) expect(await s.engine.recheck(a.id)).toBe(b === 'lost_applied' ? 'new' : 'old');
    }
  });
  it('données de démo cohérentes', async () => {
    const s = await setup();
    await seedDemo(s.vault, new DemoServiceHub(0, () => s.clock.now));
    const h = analyzeVault(s.vault.list('accounts'), s.clock.now);
    expect({ strong: h.strong, fair: h.fair, weak: h.weak, reused: h.reusedGroups.length, scheduled: h.scheduled }).toEqual({ strong: 8, fair: 1, weak: 4, reused: 1, scheduled: 7 });
    expect(h.nextRotation!.name).toBe('Courrielo');
    expect(s.vault.list('operations').every(o => o.sample)).toBe(true);
  });
});

describe('sources externes', () => {
  const sha = async (p: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(p)))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  it('n’envoie que 5 caractères de l’empreinte et lit le compte', async () => {
    const h = await sha('essai'); const urls: string[] = [];
    const src = new HibpPasswords((async (u: string) => { urls.push(u); return new Response(`${'0'.repeat(35)}:0\r\n${h.slice(5)}:42`); }) as unknown as typeof fetch);
    expect(await src.occurrences('essai')).toBe(42);
    expect(await src.occurrences('autre')).toBe(0);
    expect(urls[0]).toBe(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`);
  });
  it('source injoignable ou réponse douteuse : erreur, jamais « tout va bien »', async () => {
    for (const f of [async () => { throw new TypeError(); }, async () => new Response('', { status: 503 }), async () => new Response('<html>portail</html>')]) {
      await expect(new HibpPasswords(f as unknown as typeof fetch).occurrences('x')).rejects.toMatchObject({ code: 'source_unreachable' });
    }
  });
  it('URL : http(s) seulement', () => {
    expect(normalizeUrl('exemple.fr/a')).toBe('https://exemple.fr/a');
    for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'pas une url', 'https://a@b.fr']) expect(normalizeUrl(bad)).toBeNull();
  });
});
