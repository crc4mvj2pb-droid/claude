/**
 * Grafana : API HTTP officielle, authentifiée par le mot de passe de l'utilisateur.
 * Comportements relevés sur un serveur Grafana 11.4.0 :
 *  - mauvais mot de passe : 401 ;
 *  - après cinq erreurs, le BON mot de passe reçoit exactement le même 401 pendant cinq minutes.
 *    Un refus ne prouve donc rien à lui seul : voir `refusalIsProof` ;
 *  - politique non respectée : 400 « password-policy-infringe » ; ancien mot de passe faux : 400 aussi.
 */
import { toB64, utf8 } from '../../crypto/bytes';
import type { AutomaticConnector, ChangeResult, ConnectorContext } from '../connector';
import { safeBase } from './nextcloud';

export const grafanaBase = (url: string) => safeBase(url)?.replace(/\/(login|dashboards|d|profile|explore|\?).*$/, '') ?? null;

export function grafanaConnector(fetcher: typeof fetch = (...a) => fetch(...a)): AutomaticConnector {
  const request = (ctx: ConnectorContext, password: string, path: string, init: RequestInit = {}) => {
    const base = grafanaBase(ctx.url);
    if (!base) throw new Error('adresse non sûre');
    return fetcher(`${base}/api/${path}`, {
      ...init, signal: ctx.signal, redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { ...init.headers, Accept: 'application/json', Authorization: `Basic ${toB64(utf8(`${ctx.username}:${password}`))}` },
    });
  };
  const probe = async (ctx: ConnectorContext, password: string) => {
    const res = await request(ctx, password, 'user');
    if (res.status === 401) return 'invalid' as const;
    if (res.status !== 200) return 'unknown' as const;
    // Un portail ou un accès anonyme peut répondre 200 : il faut que Grafana nomme bien CE compte.
    const u = await res.json() as { login?: unknown; email?: unknown; isExternal?: unknown };
    const me = ctx.username.toLowerCase();
    if (![u.login, u.email].some(x => typeof x === 'string' && x.toLowerCase() === me)) return 'unknown' as const;
    return u.isExternal === true ? 'external' as const : 'valid' as const;
  };
  return {
    id: 'grafana', label: 'Grafana', mode: 'automatic', simulated: false, refusalIsProof: false,
    async changePassword(ctx, current, next): Promise<ChangeResult> {
      let who: Awaited<ReturnType<typeof probe>>;
      try { who = await probe(ctx, current); } catch { return { status: 'rejected', code: 'network' }; }
      if (who === 'invalid') return { status: 'user_action', code: 'bad_current_password' };
      // Compte géré par un annuaire : son mot de passe ne se change pas ici.
      if (who === 'external') return { status: 'user_action', code: 'manual_change_required' };
      if (who !== 'valid') return { status: 'rejected', code: 'service_error' };
      let res: Response;
      try {
        res = await request(ctx, current, 'user/password', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ oldPassword: current, newPassword: next, confirmNew: next }) });
      } catch { return { status: 'unknown', code: 'network' }; }
      if (res.status === 200) return { status: 'accepted' };
      if (res.status === 400) return { status: 'rejected', code: /policy/.test(await res.text().catch(() => '')) ? 'policy_rejected' : 'service_error' };
      if (res.status === 401 || res.status === 403 || res.status === 404) return { status: 'rejected', code: 'service_error' };
      return { status: 'unknown', code: 'service_error' };
    },
    async verify(ctx, password) { const p = await probe(ctx, password); return p === 'external' ? 'valid' : p; },
  };
}
