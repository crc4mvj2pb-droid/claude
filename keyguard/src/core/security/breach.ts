/**
 * Sources de compromission : Have I Been Pwned, et rien d'autre. Une source répond avec une donnée réelle ou lève ;
 * elle n'invente ni ne devine. Ce qui quitte l'appareil est décrit au-dessus de chaque fonction.
 */
import { KeyguardError } from '../errors';
import { utf8 } from '../crypto/bytes';
import type { BreachInfo } from '../types';

export type Fetcher = typeof fetch;
const defaultFetch: Fetcher = (...a) => fetch(...a);
export const HIBP_API = 'https://haveibeenpwned.com/api/v3';

const sha1 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', utf8(s)))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
const signal = (ms: number, outer?: AbortSignal) => (outer ? AbortSignal.any([outer, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms));
const QUIET = { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' } as const;

/** Trop de requêtes : la source dit combien de secondes attendre. */
export class RateLimited extends KeyguardError {
  constructor(readonly seconds: number) { super('breach_rate_limited'); }
}

export interface PasswordSource { occurrences(password: string, abort?: AbortSignal): Promise<number> }
export interface CatalogSource { all(abort?: AbortSignal): Promise<BreachInfo[]> }
export interface EmailSource {
  /** Vrai si l'adresse elle-même ne quitte pas l'appareil. */
  readonly anonymous: boolean;
  /** Pause entre deux adresses, selon l'abonnement. */
  readonly intervalMs: number;
  /** Noms des fuites. null : la source ne sait pas traiter cette adresse. */
  breaches(email: string, abort?: AbortSignal): Promise<string[] | null>;
}

/**
 * Pwned Passwords. Protocole k-anonymity : seuls les 5 premiers caractères du SHA-1 quittent l'appareil,
 * la comparaison se fait localement. `Add-Padding` masque la taille de la réponse.
 */
export class HibpPasswords implements PasswordSource {
  constructor(private readonly fetcher: Fetcher = defaultFetch) {}

  async occurrences(password: string, abort?: AbortSignal): Promise<number> {
    const hex = await sha1(password);
    let body: string;
    try {
      const res = await this.fetcher(`https://api.pwnedpasswords.com/range/${hex.slice(0, 5)}`, { ...QUIET, headers: { 'Add-Padding': 'true' }, cache: 'no-store', signal: signal(10_000, abort) });
      if (!res.ok) throw new Error(String(res.status));
      body = await res.text();
    } catch { throw new KeyguardError('source_unreachable'); }
    // Une page d'erreur ou un portail captif ne doit pas être lu comme « mot de passe absent ».
    const lines = body.trim().split(/\r?\n/);
    if (!lines.every(l => /^[0-9A-F]{35}:\d+$/i.test(l))) throw new KeyguardError('source_unreachable');
    const hit = lines.find(l => l.slice(0, 35).toUpperCase() === hex.slice(5));
    return hit ? Number(hit.slice(36)) : 0;
  }
}

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Catalogue public des fuites. Téléchargé EN ENTIER puis comparé ici : la source n'apprend pas quels sites vous utilisez. */
export class HibpCatalog implements CatalogSource {
  constructor(private readonly fetcher: Fetcher = defaultFetch) {}

  async all(abort?: AbortSignal): Promise<BreachInfo[]> {
    let raw: unknown;
    try {
      const res = await this.fetcher(`${HIBP_API}/breaches`, { ...QUIET, signal: signal(30_000, abort) });
      if (!res.ok) throw new Error(String(res.status));
      raw = await res.json();
    } catch { throw new KeyguardError('source_unreachable'); }
    if (!Array.isArray(raw) || !raw.length) throw new KeyguardError('source_unreachable');
    return raw.map((r: Record<string, unknown>): BreachInfo => {
      const date = Date.parse(text(r.BreachDate));
      if (!text(r.Name) || !Number.isFinite(date)) throw new KeyguardError('source_unreachable');
      const added = Date.parse(text(r.AddedDate));
      return {
        name: text(r.Name), title: text(r.Title) || text(r.Name), domain: text(r.Domain).toLowerCase(), date, addedAt: Number.isFinite(added) ? added : null,
        dataClasses: Array.isArray(r.DataClasses) ? r.DataClasses.map(c => text(c)).filter(Boolean).slice(0, 60) : [],
        verified: r.IsVerified === true, sensitive: r.IsSensitive === true, stealerLog: r.IsStealerLog === true,
        // Fuites inventées de toutes pièces ou retirées par la source : elles ne prouvent rien.
        ignored: r.IsFabricated === true || r.IsRetired === true,
      };
    });
  }
}

export const normalizeEmail = (raw: string): string | null => {
  const s = raw.trim().toLowerCase();
  return s.length <= 254 && /^[^\s@/?#]+@[^\s@/?#]+\.[^\s@/?#.]{2,}$/.test(s) ? s : null;
};

export type EmailQuery = { account: string } | { prefix: string };
export interface EmailPlan { anonymous: boolean; perMinute: number }
/** Achemine une requête : directement (extension) ou par le serveur KEYGUARD de l'utilisateur (web). */
export interface EmailGateway {
  plan(abort?: AbortSignal): Promise<EmailPlan>;
  query(q: EmailQuery, abort?: AbortSignal): Promise<Response>;
}

export const validApiKey = (k: string) => /^[0-9a-f]{32}$/i.test(k);
export const queryPath = (q: EmailQuery) => ('prefix' in q ? `/breachedaccount/range/${q.prefix}` : `/breachedaccount/${encodeURIComponent(q.account)}`);

export function readPlan(s: { Rpm?: unknown; IncludesKAnon?: unknown }): EmailPlan {
  return { anonymous: s.IncludesKAnon === true, perMinute: typeof s.Rpm === 'number' && s.Rpm > 0 ? s.Rpm : 10 };
}

/** Appel direct avec la clé de l'utilisateur. HIBP n'accepte pas ces appels depuis une page web : extension seulement. */
export function directGateway(apiKey: string, fetcher: Fetcher = defaultFetch): EmailGateway {
  const get = async (path: string, abort?: AbortSignal) => {
    try { return await fetcher(HIBP_API + path, { ...QUIET, cache: 'no-store', headers: { 'hibp-api-key': apiKey }, signal: signal(20_000, abort) }); }
    catch { throw new KeyguardError('source_unreachable'); }
  };
  return {
    async plan(abort) {
      const r = await get('/subscription/status', abort);
      if (r.status === 401) throw new KeyguardError('breach_key_refused');
      if (r.status === 429) throw new RateLimited(retryAfter(r));
      if (!r.ok) throw new KeyguardError('source_unreachable');
      try { return readPlan(await r.json() as object); } catch { throw new KeyguardError('source_unreachable'); }
    },
    query: (q, abort) => get(queryPath(q), abort),
  };
}

const retryAfter = (r: Response) => { const n = Number(r.headers.get('retry-after')); return Number.isFinite(n) && n > 0 ? Math.ceil(n) : 10; };

/**
 * Fuites d'une adresse. Avec un abonnement qui le permet, seuls les 6 premiers caractères du SHA-1 de l'adresse
 * partent. Sinon l'adresse complète est envoyée à HIBP : c'est annoncé et soumis à l'accord de l'utilisateur.
 */
export async function emailSource(gateway: EmailGateway, abort?: AbortSignal): Promise<EmailSource> {
  const plan = await gateway.plan(abort);
  return {
    anonymous: plan.anonymous,
    intervalMs: Math.ceil(60_000 / plan.perMinute) + 250, // marge conseillée par la source
    async breaches(email, stop) {
      const hash = await sha1(email);
      const r = await gateway.query(plan.anonymous ? { prefix: hash.slice(0, 6) } : { account: email }, stop);
      if (r.status === 404) return [];
      if (r.status === 400) return null;
      if (r.status === 401) throw new KeyguardError('breach_key_refused');
      if (r.status === 429) throw new RateLimited(retryAfter(r));
      if (!r.ok) throw new KeyguardError('source_unreachable');
      let raw: unknown;
      try { raw = await r.json(); } catch { throw new KeyguardError('source_unreachable'); }
      if (!Array.isArray(raw)) throw new KeyguardError('source_unreachable');
      if (!plan.anonymous) return names(raw.map(x => (x as { Name?: unknown })?.Name));
      // Les autres adresses du même préfixe ne nous regardent pas : rien n'en est gardé.
      if (!raw.every(x => /^[0-9A-F]{34}$/i.test(String((x as { hashSuffix?: unknown })?.hashSuffix)))) throw new KeyguardError('source_unreachable');
      const mine = (raw as { hashSuffix: string; websites: unknown }[]).find(x => x.hashSuffix.toUpperCase() === hash.slice(6));
      return mine ? names(mine.websites) : [];
    },
  };
}
function names(v: unknown): string[] {
  if (!Array.isArray(v) || !v.every(n => typeof n === 'string' && n)) throw new KeyguardError('source_unreachable');
  return v as string[];
}
