/**
 * Matrix (Synapse, Dendrite, Conduit…) : API client officielle v3.
 * Comportements relevés sur un serveur Synapse 1.167.1 :
 *  - mauvais mot de passe OU compte inconnu : 403 M_FORBIDDEN ;
 *  - trop d'essais : 429 M_LIMIT_EXCEEDED pendant plusieurs minutes -> on ne conclut pas ;
 *  - politique non respectée : 400 M_PASSWORD_TOO_SHORT, M_WEAK_PASSWORD… ;
 *  - changement : 401 avec la liste des étapes demandées, puis nouvelle demande avec le mot de passe.
 * Chaque connexion ouvre une session : elle est toujours refermée. Les autres appareils restent connectés
 * (`logout_devices: false`), sinon les clés de messages chiffrés non sauvegardées seraient perdues.
 */
import type { AutomaticConnector, ChangeResult, ConnectorContext } from '../connector';
import { safeBase } from './nextcloud';

export const matrixBase = (url: string) => { const b = safeBase(url); return b && new URL(b).origin; };

type Login = { state: 'valid'; token: string } | { state: 'invalid' | 'mfa' | 'unknown' };
interface Reply { status: number; body: Record<string, unknown> }

export function matrixConnector(fetcher: typeof fetch = (...a) => fetch(...a)): AutomaticConnector {
  const call = async (ctx: ConnectorContext, path: string, body: unknown, token?: string): Promise<Reply> => {
    const base = matrixBase(ctx.url);
    if (!base) throw new Error('adresse non sûre');
    const res = await fetcher(`${base}/_matrix/client/v3/${path}`, {
      method: 'POST', body: JSON.stringify(body), signal: ctx.signal, redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    });
    const json = await res.json().catch(() => null) as unknown;
    return { status: res.status, body: json && typeof json === 'object' ? json as Record<string, unknown> : {} };
  };
  const proof = (ctx: ConnectorContext, password: string) => ({ type: 'm.login.password', identifier: { type: 'm.id.user', user: ctx.username }, password });
  const login = async (ctx: ConnectorContext, password: string): Promise<Login> => {
    const r = await call(ctx, 'login', { ...proof(ctx, password), initial_device_display_name: 'KEYGUARD (vérification)' });
    if (r.status === 200 && typeof r.body.access_token === 'string') return { state: 'valid', token: r.body.access_token };
    if (r.status === 403 && r.body.errcode === 'M_FORBIDDEN') return { state: 'invalid' };
    return { state: 'unknown' };
  };
  /** Au mieux : une session de vérification oubliée ne change rien au mot de passe. */
  const logout = (ctx: ConnectorContext, token: string) => call(ctx, 'logout', {}, token).catch(() => undefined);

  return {
    id: 'matrix', label: 'Matrix', mode: 'automatic', simulated: false,
    async changePassword(ctx, current, next): Promise<ChangeResult> {
      let who: Login;
      try { who = await login(ctx, current); } catch { return { status: 'rejected', code: 'network' }; }
      if (who.state === 'invalid') return { status: 'user_action', code: 'bad_current_password' };
      if (who.state !== 'valid') return { status: 'rejected', code: 'service_error' };
      const { token } = who;
      try {
        const ask = { new_password: next, logout_devices: false };
        let first: Reply;
        // Sans preuve d'identité, cette première demande ne peut rien changer : elle donne les étapes exigées.
        try { first = await call(ctx, 'account/password', ask, token); } catch { return { status: 'unknown', code: 'network' }; }
        if (first.status === 200) return { status: 'accepted' };
        if (first.status === 400) return { status: 'rejected', code: 'policy_rejected' };
        const flows = Array.isArray(first.body.flows) ? first.body.flows as { stages?: unknown }[] : [];
        if (first.status !== 401 || typeof first.body.session !== 'string') return { status: 'rejected', code: 'service_error' };
        if (!flows.some(f => Array.isArray(f.stages) && f.stages.length === 1 && f.stages[0] === 'm.login.password')) return { status: 'user_action', code: 'mfa_required' };
        let r: Reply;
        try { r = await call(ctx, 'account/password', { ...ask, auth: { ...proof(ctx, current), session: first.body.session } }, token); } catch { return { status: 'unknown', code: 'network' }; }
        if (r.status === 200) return { status: 'accepted' };
        if (r.status === 400) return { status: 'rejected', code: 'policy_rejected' };
        if (r.status === 401 || r.status === 403 || r.status === 429) return { status: 'rejected', code: 'service_error' };
        return { status: 'unknown', code: 'service_error' };
      } finally { await logout(ctx, token); }
    },
    async verify(ctx, password) {
      const r = await login(ctx, password);
      if (r.state === 'valid') { await logout(ctx, r.token); return 'valid'; }
      return r.state === 'invalid' ? 'invalid' : 'unknown';
    },
  };
}
