import { beforeAll, describe, expect, it } from 'vitest';
import { loadStrength } from '../src/core/security/strength';
import { realConnector } from '../src/core/rotation/connectors';
import { grafanaConnector } from '../src/core/rotation/connectors/grafana';
import { matrixConnector } from '../src/core/rotation/connectors/matrix';
import { setup } from './helpers';

/** Doublures qui reprennent les réponses relevées sur de vrais serveurs (Synapse 1.167.1, Grafana 11.4.0). */
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
function synapse(live: string, o: { flows?: string[]; limited?: boolean; onChange?: () => void } = {}) {
  const s = { live, open: new Set<string>(), n: 0, bodies: [] as Record<string, unknown>[] };
  const f = (async (u: string, init: RequestInit) => {
    const path = u.split('/v3/')[1], b = JSON.parse(String(init.body)) as Record<string, any>, token = new Headers(init.headers).get('authorization')?.slice(7);
    s.bodies.push(b);
    if (path === 'login') {
      if (o.limited) return reply(429, { errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: 1 });
      if (b.password !== s.live) return reply(403, { errcode: 'M_FORBIDDEN' });
      const t = `t${++s.n}`; s.open.add(t); return reply(200, { access_token: t });
    }
    if (!token || !s.open.has(token)) return reply(401, { errcode: 'M_UNKNOWN_TOKEN' });
    if (path === 'logout') { s.open.delete(token); return reply(200, {}); }
    if (b.new_password.length < 12) return reply(400, { errcode: 'M_PASSWORD_TOO_SHORT' });
    if (!b.auth) return reply(401, { session: 'x', flows: [{ stages: o.flows ?? ['m.login.password'] }], params: {} });
    if (b.auth.password !== s.live) return reply(401, { errcode: 'M_FORBIDDEN', flows: [], session: 'x' });
    s.live = b.new_password; o.onChange?.(); return reply(200, {});
  }) as unknown as typeof fetch;
  return { s, f };
}
function grafana(live: string, o: { external?: boolean } = {}) {
  const s = { live, errors: 0 };
  const f = (async (u: string, init: RequestInit) => {
    const [, pw] = atob(new Headers(init.headers).get('authorization')!.slice(6)).split(/:(.*)/s);
    if (s.errors >= 5 || pw !== s.live) { s.errors++; return reply(401, { messageId: 'password-auth.failed' }); }
    if (u.endsWith('/user')) return reply(200, { login: 'u', isExternal: !!o.external });
    s.live = (JSON.parse(String(init.body)) as { newPassword: string }).newPassword; return reply(200, {});
  }) as unknown as typeof fetch;
  return { s, f };
}

beforeAll(loadStrength);

describe('Matrix', () => {
  it('change, vérifie, referme ses sessions et ne déconnecte pas les autres appareils', async () => {
    const m = synapse(''), t = await setup([matrixConnector(m.f)]), a = await t.add('matrix');
    m.s.live = a.current.value;
    expect(await t.engine.rotate(a.id)).toBe('success');
    expect(t.vault.get('accounts', a.id)!.current.value).toBe(m.s.live);
    expect(m.s.open.size).toBe(0);
    expect(m.s.bodies.filter(b => 'new_password' in b).every(b => b.logout_devices === false)).toBe(true);
  });
  it('étape supplémentaire exigée : s’arrête sans rien changer', async () => {
    const m = synapse('', { flows: ['m.login.password', 'm.login.email.identity'] }), t = await setup([matrixConnector(m.f)]), a = await t.add('matrix');
    m.s.live = a.current.value;
    expect(await t.engine.rotate(a.id)).toBe('requires_action');
    expect([m.s.live, t.vault.get('accounts', a.id)!.rotation.reason]).toEqual([a.current.value, 'mfa_required']);
  });
  it('trop d’essais après le changement : incertain, les deux gardés', async () => {
    const o = { limited: false, onChange: () => { o.limited = true; } }, m = synapse('', o), t = await setup([matrixConnector(m.f)]), a = await t.add('matrix');
    m.s.live = a.current.value;
    expect(await t.engine.rotate(a.id)).toBe('requires_action');
    const x = t.vault.get('accounts', a.id)!;
    expect([x.current.value, x.candidate!.value, x.rotation.reason]).toEqual([a.current.value, m.s.live, 'uncertain']);
  });
});

describe('Grafana', () => {
  it('change et vérifie', async () => {
    const g = grafana(''), t = await setup([grafanaConnector(g.f)]), a = await t.add('grafana');
    g.s.live = a.current.value;
    expect(await t.engine.rotate(a.id)).toBe('success');
    expect(t.vault.get('accounts', a.id)!.current.value).toBe(g.s.live);
  });
  it('compte bloqué par Grafana : un refus n’est jamais présenté comme une preuve', async () => {
    const g = grafana('autre'), t = await setup([grafanaConnector(g.f)]), a = await t.add('grafana');
    g.s.errors = 5; g.s.live = a.current.value;
    expect(await t.engine.checkCurrent(a.id)).toBe('unknown');
    await t.engine.rotate(a.id);
    expect(await t.engine.recheck(a.id)).toBe('unknown');
    expect(t.vault.get('accounts', a.id)!.current.value).toBe(g.s.live);
  });
  it('compte d’annuaire : procédure guidée', async () => {
    const g = grafana('', { external: true }), t = await setup([grafanaConnector(g.f)]), a = await t.add('grafana');
    g.s.live = a.current.value;
    expect(await t.engine.rotate(a.id)).toBe('requires_action');
    expect(t.vault.get('accounts', a.id)!.rotation.reason).toBe('manual_change_required');
  });
});

it('adresses : jamais de mot de passe en clair sur le réseau', () => {
  for (const id of ['nextcloud', 'matrix', 'grafana']) {
    const { base } = realConnector(id)!;
    expect(base('http://service.example/')).toBeNull();
    expect(base('http://127.0.0.1:8080/')).toBe('http://127.0.0.1:8080');
    expect(base('https://service.example/login?x=1')).toBe('https://service.example');
  }
  expect(realConnector('grafana')!.base('https://x.example/outils/d/abc/vue')).toBe('https://x.example/outils');
});
