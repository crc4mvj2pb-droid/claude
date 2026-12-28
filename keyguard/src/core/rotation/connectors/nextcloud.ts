/**
 * Nextcloud : API officielle « provisioning » (OCS), authentifiée par le mot de passe de l'utilisateur lui-même.
 * Comportements relevés sur un serveur Nextcloud 31.0.5 :
 *  - mauvais mot de passe : 401, message « Unauthorised » ;
 *  - bon mot de passe mais 2FA active : 401 aussi, avec un AUTRE message -> on ne conclut pas ;
 *  - politique non respectée : 400, code OCS 107, rien n'est changé ;
 *  - trop d'erreurs : réponses ralenties jusqu'à 25 s, ou 429 -> on ne conclut pas.
 */
import { toB64, utf8 } from '../../crypto/bytes';
import type { AutomaticConnector, ChangeResult, ConnectorContext } from '../connector';

/** Adresse sans paramètres. null si l'adresse exposerait le mot de passe en clair. */
export function safeBase(url: string): string | null {
  try {
    const u = new URL(url);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch { return null; }
}
export const nextcloudBase = (url: string) => safeBase(url)?.replace(/\/(index\.php|login|apps|settings|s)(\/.*)?$/, '') ?? null;

type Probe = { state: 'valid'; id: string } | { state: 'invalid' | 'mfa' | 'unknown' };

export function nextcloudConnector(fetcher: typeof fetch = (...a) => fetch(...a)): AutomaticConnector {
  const request = (ctx: ConnectorContext, password: string, path: string, init: RequestInit = {}) => {
    const base = nextcloudBase(ctx.url);
    if (!base) throw new Error('adresse non sûre');
    return fetcher(`${base}/ocs/v2.php/cloud/${path}`, {
      ...init, signal: ctx.signal,
      // Une redirection emporterait l'en-tête d'authentification vers une destination non prévue.
      redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { ...init.headers, 'OCS-APIRequest': 'true', Accept: 'application/json', Authorization: `Basic ${toB64(utf8(`${ctx.username}:${password}`))}` },
    });
  };

  const probe = async (ctx: ConnectorContext, password: string): Promise<Probe> => {
    const res = await request(ctx, password, 'user');
    if (res.status === 401) return { state: /Unauthorised/.test(await res.text()) ? 'invalid' : 'mfa' };
    if (res.status !== 200) return { state: 'unknown' };
    const body = await res.json() as { ocs?: { data?: { id?: unknown } } };
    const id = body.ocs?.data?.id;
    return typeof id === 'string' && id ? { state: 'valid', id } : { state: 'unknown' };
  };

  return {
    id: 'nextcloud', label: 'Nextcloud', mode: 'automatic', simulated: false,

    async changePassword(ctx, current, next): Promise<ChangeResult> {
      // Avant l'envoi, tout échec est certain : rien n'a été modifié.
      let who: Probe;
      try { who = await probe(ctx, current); } catch { return { status: 'rejected', code: 'network' }; }
      if (who.state === 'mfa') return { status: 'user_action', code: 'mfa_required' };
      if (who.state === 'invalid') return { status: 'user_action', code: 'bad_current_password' };
      if (who.state !== 'valid') return { status: 'rejected', code: 'service_error' };

      let res: Response;
      try {
        res = await request(ctx, current, `users/${encodeURIComponent(who.id)}`, { method: 'PUT', body: new URLSearchParams({ key: 'password', value: next }) });
      } catch { return { status: 'unknown', code: 'network' }; }
      if (res.status === 200) return { status: 'accepted' };
      if (res.status === 400) return { status: 'rejected', code: 'policy_rejected' };
      if (res.status === 401 || res.status === 403 || res.status === 404) return { status: 'rejected', code: 'service_error' };
      return { status: 'unknown', code: 'service_error' };
    },

    async verify(ctx, password) {
      const p = await probe(ctx, password);
      return p.state === 'valid' || p.state === 'invalid' ? p.state : 'unknown';
    },
  };
}
