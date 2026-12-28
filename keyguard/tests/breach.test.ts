import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { KeyguardError } from '../src/core/errors';
import { Scheduler } from '../src/core/rotation/scheduler';
import { analyzeVault, DAY } from '../src/core/security/analysis';
import { directGateway, emailSource, HibpCatalog, HibpPasswords, normalizeEmail, RateLimited, type EmailSource } from '../src/core/security/breach';
import { sameSite } from '../src/core/security/exposure';
import { BreachMonitor, monitorState } from '../src/core/security/monitor';
import { loadStrength } from '../src/core/security/strength';
import { remoteHeader } from '../src/core/sync/engine';
import { httpTransport, relayGateway } from '../src/core/sync/transport';
import type { BreachInfo } from '../src/core/types';
// @ts-expect-error module JavaScript sans types
import { createKeyguardServer } from '../server/keyguard-server.mjs';
import { fake, setup } from './helpers';

beforeAll(loadStrength);
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex').toUpperCase();
const info = (name: string, domain: string, day: string, o: Partial<BreachInfo> = {}): BreachInfo =>
  ({ name, title: name, domain, date: Date.parse(day), addedAt: Date.parse(day), dataClasses: ['Email addresses', 'Passwords'], verified: true, sensitive: false, stealerLog: false, ignored: false, ...o });

async function world(o: { pwned?: Record<string, number>; catalog?: BreachInfo[]; emails?: Record<string, string[]>; passwords?: () => never; source?: EmailSource } = {}) {
  const f = fake({ change: { status: 'accepted' }, applies: true });
  const s = await setup([f.connector]);
  const add = async (name: string, url: string, username: string, password: string) => {
    const a = await s.service.add({ name, url, username, password, category: 'other', notes: '', connectorId: 'fake' });
    return a.id;
  };
  const asked: string[] = [];
  const source: EmailSource = o.source ?? { anonymous: false, intervalMs: 0, breaches: async e => { asked.push(e); return o.emails?.[e] ?? []; } };
  const monitor = new BreachMonitor(s.vault, {
    passwords: { occurrences: async p => (o.passwords ? o.passwords() : o.pwned?.[p] ?? 0) },
    catalog: { all: async () => o.catalog ?? [info('Autre', 'autre.example', '2020-01-01')] },
    emails: o.emails || o.source ? async () => source : null,
  });
  const exposure = (id: string) => analyzeVault(s.vault.list('accounts'), s.clock.now, monitorState(s.vault)).accounts.find(h => h.account.id === id)!.exposure;
  return { ...s, f, add, monitor, exposure, asked, a: (id: string) => s.vault.get('accounts', id)! };
}
const STRONG = 'vG7#kPq2!xLm9@Tz', OTHER = 'Rw4$nHb8%cYd3&Js';

describe('niveaux', () => {
  it('non analysé n’est jamais « safe » ; safe après une vraie réponse seulement', async () => {
    const w = await world(); const id = await w.add('A', 'https://a.example/', 'x', STRONG);
    expect(w.exposure(id).level).toBe('unchecked');
    await w.monitor.scan();
    expect(w.exposure(id)).toMatchObject({ level: 'safe', gaps: ['no_email'], checkedAt: w.clock.now });
  });
  it('source en panne : rien n’est conclu, l’échec est daté, le dernier succès reste', async () => {
    const w = await world({ passwords: () => { throw new KeyguardError('source_unreachable'); } });
    const id = await w.add('A', '', 'x', STRONG);
    expect((await w.monitor.scan()).passwords).toBe('source_unreachable');
    expect(w.exposure(id).level).toBe('unchecked');
    expect(monitorState(w.vault)).toMatchObject({ lastRunAt: null, runs: { passwords: { okAt: null, error: 'source_unreachable' }, sites: { error: null } } });
  });
  it('mot de passe exposé : compromis, daté de la première détection, une seule alerte', async () => {
    const w = await world({ pwned: { [STRONG]: 42 } }); const id = await w.add('A', '', 'x', STRONG);
    await w.monitor.scan(); const first = w.clock.now;
    await w.vault.mutate(tx => { const n = w.vault.list('notifications')[0]!; tx.put('notifications', { ...n, read: true }); });
    w.clock.now += 9 * DAY; await w.monitor.scan();
    expect(w.exposure(id)).toMatchObject({ level: 'compromised', risk: 'critical', checkedAt: w.clock.now, findings: [{ kind: 'password', count: 42, detectedAt: first }] });
    expect(w.vault.list('notifications').map(n => [n.kind, n.read])).toEqual([['breach_found', true]]);
  });
  it('faible et réutilisé : avertissement', async () => {
    const w = await world(); const a = await w.add('A', '', 'x', 'soleil1998'), b = await w.add('B', '', 'y', 'soleil1998');
    await w.monitor.scan();
    expect(w.exposure(a).level).toBe('warning');
    expect(w.exposure(b).findings.map(f => f.kind).sort()).toEqual(['reused', 'weak']);
  });
  it('compte confirmé dans la fuite de son site ; le compte partageant le mot de passe est signalé', async () => {
    const w = await world({ catalog: [info('Fuite', 'site.example', '2024-05-01')], emails: { 'moi@x.fr': ['Fuite'] } });
    const id = await w.add('A', 'https://www.login.site.example/x', ' Moi@X.fr ', STRONG), peer = await w.add('B', 'https://b.example', 'zz', STRONG);
    await w.monitor.scan();
    expect(w.asked).toEqual(['moi@x.fr']);
    expect(w.exposure(id)).toMatchObject({ level: 'compromised', findings: [{ kind: 'account', risk: 'critical' }, { kind: 'reused' }] });
    expect(w.exposure(peer)).toMatchObject({ level: 'warning', findings: [{ kind: 'reused', risk: 'high', exposedBy: 'A' }] });
    expect(w.vault.list('notifications').map(n => n.kind).sort()).toEqual(['account_exposed', 'email_exposed']);
  });
  it('site touché : avertissement sans adresse vérifiée, levé si l’adresse n’y est pas, sauf fuite sensible', async () => {
    const catalog = [info('Fuite', 'site.example', '2024-05-01')];
    const w1 = await world({ catalog }); const a = await w1.add('A', 'https://site.example', 'moi@x.fr', STRONG); await w1.monitor.scan();
    expect(w1.exposure(a)).toMatchObject({ level: 'warning', findings: [{ kind: 'site', hidden: false }] });
    const w2 = await world({ catalog, emails: {} }); const b = await w2.add('A', 'https://site.example', 'moi@x.fr', STRONG); await w2.monitor.scan();
    expect(w2.exposure(b).level).toBe('safe');
    const w3 = await world({ catalog: [info('Fuite', 'site.example', '2024-05-01', { sensitive: true })], emails: {} }); const c = await w3.add('A', 'https://site.example', 'moi@x.fr', STRONG); await w3.monitor.scan();
    expect(w3.exposure(c)).toMatchObject({ level: 'warning', findings: [{ kind: 'site', hidden: true }] });
  });
  it('date d’ajout au coffre ≠ changement de mot de passe : une vieille fuite reste signalée', async () => {
    const w = await world({ catalog: [info('Fuite', 'site.example', '2012-05-01')], emails: { 'moi@x.fr': ['Fuite'] } });
    const id = await w.add('A', 'https://site.example', 'moi@x.fr', STRONG); w.f.state.live = STRONG;
    await w.monitor.scan(); expect(w.exposure(id).level).toBe('compromised');
    w.clock.now += DAY; await w.engine.rotate(id); await w.monitor.scan();
    expect(w.exposure(id)).toMatchObject({ level: 'safe', past: [{ name: 'Fuite' }] });
  });
  it('« déjà changé » vaut pour ce mot de passe seulement et s’annule', async () => {
    const w = await world({ catalog: [info('Fuite', 'site.example', '2026-06-01')], emails: { 'moi@x.fr': ['Fuite'] } });
    const id = await w.add('A', 'https://site.example', 'moi@x.fr', STRONG); await w.monitor.scan();
    await w.monitor.acknowledge(id, true); expect(w.exposure(id).level).toBe('safe');
    await w.monitor.acknowledge(id, false); expect(w.exposure(id).level).toBe('compromised');
    await w.monitor.acknowledge(id, true); w.clock.now += DAY;
    await w.service.update(id, { name: 'A', url: 'https://site.example', username: 'moi@x.fr', password: OTHER, category: 'other', notes: '' }); await w.monitor.scan();
    expect(w.exposure(id).level).toBe('compromised');
  });
  it('domaines : exact ou sous-domaine', () => {
    expect([sameSite('linkedin.com', 'linkedin.com'), sameSite('fr.linkedin.com', 'linkedin.com'), sameSite('monlinkedin.com', 'linkedin.com'), sameSite('a.com', ''), sameSite('a.com', 'com')]).toEqual([true, true, false, false, false]);
    expect([normalizeEmail(' A@B.fr '), normalizeEmail('4471 902'), normalizeEmail('a@b/../x.fr'), normalizeEmail('a@b')]).toEqual(['a@b.fr', null, null, null]);
  });
  it('limite de débit : attend puis reprend ; trop longue, garde ce qui est acquis', async () => {
    let n = 0;
    const w = await world({ source: { anonymous: false, intervalMs: 0, breaches: async () => { n++; if (n === 1) throw new RateLimited(0); if (n >= 3) throw new RateLimited(3600); return []; } } });
    await w.add('A', '', 'a@x.fr', STRONG); await w.add('B', '', 'b@x.fr', OTHER);
    expect((await w.monitor.scan()).emails).toBe('breach_rate_limited');
    expect(Object.keys(monitorState(w.vault).emails)).toEqual(['a@x.fr']);
  });
});

describe('prochaine rotation', () => {
  it('l’analyse ne lance ni ne programme rien', async () => {
    const w = await world({ pwned: { [STRONG]: 9 } }); const id = await w.add('A', '', 'x', STRONG);
    await w.monitor.scan();
    expect(w.f.state.seen).toEqual([]); expect(w.a(id).rotation).toMatchObject({ enabled: false, nextAt: null, state: 'idle' });
  });
  it('rejoint la date du prochain cycle, passe par le moteur, puis retrouve son planning', async () => {
    const w = await world(); const id = await w.add('A', '', 'x', STRONG), other = await w.add('B', '', 'y', OTHER);
    w.f.state.live = STRONG;
    await w.vault.mutate(tx => { const b = tx.get('accounts', other); b.rotation.enabled = true; b.rotation.nextAt = tx.now + 3 * DAY; tx.put('accounts', b); });
    const at = await w.service.joinNextCycle([id]);
    expect(at).toBe(w.clock.now + 3 * DAY); expect(w.f.state.seen).toEqual([]);
    const scheduler = new Scheduler(w.vault, w.engine);
    await scheduler.tick(); expect(w.f.state.seen).toEqual([]);
    await w.vault.mutate(tx => { const b = tx.get('accounts', other); b.rotation.enabled = false; tx.put('accounts', b); });
    w.clock.now = at; await scheduler.tick();
    expect(w.a(id).current).toMatchObject({ value: w.f.state.live, verifiedBy: 'connector' });
    expect(w.a(id).rotation).toMatchObject({ enabled: false, nextAt: null, queued: null });
  });
  it('7 jours au plus, demain sans planning, jamais plus tard que prévu, et réversible', async () => {
    const w = await world(); const id = await w.add('A', '', 'x', STRONG), other = await w.add('B', '', 'y', OTHER);
    expect(await w.service.joinNextCycle([id])).toBe(w.clock.now + DAY);
    await w.service.leaveNextCycle(id); expect(w.a(id).rotation).toMatchObject({ enabled: false, nextAt: null, queued: null });
    await w.service.setSchedule(other, true, 90);
    expect(await w.service.joinNextCycle([id])).toBe(w.clock.now + 7 * DAY);
    const planned = w.a(other).rotation.nextAt!;
    await w.service.joinNextCycle([other]); expect(w.a(other).rotation.nextAt).toBe(w.clock.now + 7 * DAY);
    await w.service.leaveNextCycle(other); expect(w.a(other).rotation).toMatchObject({ enabled: true, nextAt: planned });
  });
  it('refusé tant qu’une rotation est en suspens, et sans effet partiel', async () => {
    const f = fake({ change: { status: 'unknown', code: 'timeout' }, verify: 'unknown' });
    const s = await setup([f.connector]); const a = await s.add(), b = await s.add();
    await s.engine.rotate(a.id);
    await expect(s.service.joinNextCycle([b.id, a.id])).rejects.toMatchObject({ code: 'unresolved_rotation' });
    expect(s.vault.get('accounts', b.id)!.rotation.enabled).toBe(false);
  });
});

describe('ce qui sort de l’appareil', () => {
  const spy = (reply: (url: string) => Response) => { const log: { url: string; init: RequestInit }[] = []; return { log, fetcher: (async (u: string, init: RequestInit) => { log.push({ url: String(u), init }); return reply(String(u)); }) as typeof fetch }; };
  it('mot de passe : 5 caractères d’empreinte ; catalogue : aucun paramètre', async () => {
    const p = spy(() => new Response(`${sha1(STRONG).slice(5)}:3`)); expect(await new HibpPasswords(p.fetcher).occurrences(STRONG)).toBe(3);
    expect(p.log[0]!.url).toBe(`https://api.pwnedpasswords.com/range/${sha1(STRONG).slice(0, 5)}`);
    expect(JSON.stringify(p.log)).not.toContain(STRONG); expect(JSON.stringify(p.log)).not.toContain(sha1(STRONG).slice(5));
    const c = spy(() => Response.json([{ Name: 'X', Title: 'X', Domain: 'X.example', BreachDate: '2020-02-03', DataClasses: ['Passwords'], IsVerified: true, IsFabricated: true }]));
    expect(await new HibpCatalog(c.fetcher).all()).toMatchObject([{ name: 'X', domain: 'x.example', ignored: true }]);
    expect(c.log.map(l => l.url)).toEqual(['https://haveibeenpwned.com/api/v3/breaches']);
    for (const bad of [Response.json([]), Response.json({}), new Response('<html>'), new Response('', { status: 503 })]) await expect(new HibpCatalog(spy(() => bad).fetcher).all()).rejects.toMatchObject({ code: 'source_unreachable' });
  });
  it('adresse : seul le préfixe part quand l’abonnement le permet', async () => {
    const h = sha1('moi@x.fr');
    const s = spy(u => (u.endsWith('/status') ? Response.json({ Rpm: 600, IncludesKAnon: true }) : Response.json([{ hashSuffix: '0'.repeat(34), websites: ['Voisin'] }, { hashSuffix: h.slice(6), websites: ['Mienne'] }])));
    const src = await emailSource(directGateway('a'.repeat(32), s.fetcher));
    expect(await src.breaches('moi@x.fr')).toEqual(['Mienne']);
    expect(s.log[1]!.url).toBe(`https://haveibeenpwned.com/api/v3/breachedaccount/range/${h.slice(0, 6)}`);
    expect(JSON.stringify(s.log)).not.toMatch(/moi|x\.fr/);
  });
  it('codes de réponse : 404 = aucune, 401 = clé, 429 = attendre, reste = inconnu', async () => {
    const src = (r: () => Response) => emailSource(directGateway('a'.repeat(32), spy(u => (u.endsWith('/status') ? Response.json({ Rpm: 10 }) : r())).fetcher));
    expect((await src(() => new Response())).intervalMs).toBe(6000);
    expect(await (await src(() => new Response(null, { status: 404 }))).breaches('a@b.fr')).toEqual([]);
    expect(await (await src(() => Response.json([{ Name: 'A' }]))).breaches('a@b.fr')).toEqual(['A']);
    await expect((await src(() => new Response(null, { status: 401 }))).breaches('a@b.fr')).rejects.toMatchObject({ code: 'breach_key_refused' });
    await expect((await src(() => new Response(null, { status: 429, headers: { 'retry-after': '7' } }))).breaches('a@b.fr')).rejects.toMatchObject({ seconds: 7 });
    for (const r of [() => new Response(null, { status: 403 }), () => new Response('ok'), () => Response.json({}), () => Response.json([{}])]) await expect((await src(r)).breaches('a@b.fr')).rejects.toMatchObject({ code: 'source_unreachable' });
  });
});

describe('relais du serveur', () => {
  const open: Server[] = [];
  const listen = async (s: Server) => { open.push(s); await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok)); return `http://127.0.0.1:${(s.address() as AddressInfo).port}`; };
  afterAll(() => { for (const s of open) s.close(); });
  it('ajoute la clé, exige un coffre enregistré, distingue les refus', async () => {
    const seen: { url: string; key: unknown }[] = [];
    let keyOk = true;
    const hibp = await listen(createServer((q, r) => { seen.push({ url: q.url!, key: q.headers['hibp-api-key'] }); r.statusCode = !keyOk ? 401 : q.url!.includes('limite') ? 429 : q.url!.includes('rien') ? 404 : 200; if (r.statusCode === 429) r.setHeader('retry-after', '5'); r.end(q.url!.endsWith('/status') ? '{"Rpm":10,"IncludesKAnon":false,"SubscribedUntil":"x"}' : '[{"Name":"A"}]'); }));
    const make = async (hibpKey?: string) => listen(createKeyguardServer({ dataDir: await mkdtemp(join(tmpdir(), 'kg-')), registrationKey: 'k', hibpKey, hibpApi: hibp }));
    const { vault } = await setup(); const id = vault.header.vaultId, token = 't'.repeat(40);
    const url = await make('CLE-SERVEUR');
    await expect(relayGateway({ url, token }, id).plan()).rejects.toMatchObject({ code: 'sync_refused' });
    expect(seen).toEqual([]);
    await httpTransport({ url, token }, id).create(await remoteHeader(vault), 'k');
    const src = await emailSource(relayGateway({ url, token }, id));
    expect([await src.breaches('a+b@x.fr'), await src.breaches('rien@x.fr')]).toEqual([['A'], []]);
    await expect(src.breaches('limite@x.fr')).rejects.toMatchObject({ seconds: 5 });
    expect(seen[1]).toEqual({ url: '/breachedaccount/a%2Bb%40x.fr', key: 'CLE-SERVEUR' });
    const raw = await fetch(`${url}/api/v1/vaults/${id}/breach`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: '{"account":"../../x"}' }); expect(raw.status).toBe(400);
    keyOk = false; await expect(src.breaches('a@x.fr')).rejects.toMatchObject({ code: 'breach_key_refused' });
    const none = await make(); await httpTransport({ url: none, token }, id).create(await remoteHeader(vault), 'k');
    await expect(relayGateway({ url: none, token }, id).plan()).rejects.toMatchObject({ code: 'breach_key_missing' });
  });
});
