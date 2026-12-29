/**
 * Règles du serveur de synchronisation, sans rien savoir du réseau ni du stockage. Deux usages : keyguard-server.mjs
 * (fichiers, à installer soi-même) et netlify/functions/sync.mjs (base de données).
 *
 * `store` : `load(id)`, et `exclusive(id, box => …)` qui garantit une seule opération à la fois par coffre. La comparaison
 * de version et l'écriture sont alors indivisibles ; `box` lit, écrit ou supprime ce coffre.
 * Requête : { method, id, action, auth, key, since, body() }.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

export const MAX_BODY = 25 * 1024 * 1024;
const COLLECTIONS = new Set(['accounts', 'operations', 'events', 'notifications', 'settings', 'devices', 'monitor']);

const sha = s => createHash('sha256').update(s).digest();
const same = (a, b) => timingSafeEqual(sha(a), sha(b));
const str = (v, max = 4096) => typeof v === 'string' && v.length <= max;
export class Http extends Error { constructor(status) { super(String(status)); this.status = status; } }

const validHeader = (h, id) => h && h.value?.vaultId === id && str(h.sealed?.iv) && str(h.sealed?.ct, 20000) && str(h.value?.wraps?.master?.ct) && str(h.value?.kdf?.salt);
const validKey = k => str(k, 200) && COLLECTIONS.has(k.split('/')[0]) && /^[a-z]+\/[A-Za-z0-9-]+$/.test(k);
const validRecord = (r, key) => r === null || (r && r.key === key && `${r.collection}/${r.id}` === key && Number.isInteger(r.rev) && Number.isFinite(r.updatedAt) && str(r.iv, 64) && str(r.ct, 5_000_000));

export function createApi({ store, registrationKey, hibpKey, hibpApi = 'https://haveibeenpwned.com/api/v3', maxVault = 100 * 1024 * 1024 }) {
  /** Refuse plutôt que de garder un coffre qu'on ne pourrait plus renvoyer. */
  const fits = v => { if (JSON.stringify(v).length > maxVault) throw new Http(413); return v; };
  /** Relais vers Have I Been Pwned, réservé aux appareils d'un coffre enregistré. Rien n'est conservé ni journalisé. */
  async function breach(req) {
    const token = /^Bearer (.{20,200})$/.exec(req.auth ?? '')?.[1];
    const v = token && await store.load(req.id);
    if (!v || !timingSafeEqual(Buffer.from(v.token, 'hex'), sha(token))) throw new Http(401);
    if (!hibpKey) throw new Http(501);
    let path = '/subscription/status';
    if (req.method === 'POST') {
      const q = await req.body();
      if (/^[0-9A-F]{6}$/.test(q?.prefix ?? '')) path = `/breachedaccount/range/${q.prefix}`;
      else if (str(q?.account, 254) && /^[^\s@/?#]+@[^\s@/?#]+$/.test(q.account)) path = `/breachedaccount/${encodeURIComponent(q.account)}`;
      else throw new Http(400);
    } else if (req.method !== 'GET') throw new Http(404);
    let r;
    try { r = await fetch(hibpApi + path, { headers: { 'hibp-api-key': hibpKey, 'user-agent': 'KEYGUARD-server' }, redirect: 'error', signal: AbortSignal.timeout(15_000) }); } catch { throw new Http(502); }
    if (r.status === 429) throw Object.assign(new Http(429), { headers: { 'Retry-After': /^\d{1,5}$/.exec(r.headers.get('retry-after') ?? '')?.[0] ?? '10' } });
    // 424 : la clé du serveur est refusée. Un 401 ferait croire au client que SON accès l'est.
    if (r.status === 401) throw new Http(424);
    if (r.status === 404) return []; // aucune fuite pour cette adresse
    if (r.status === 400) throw new Http(400);
    if (!r.ok) throw new Http(502);
    const data = await r.json().catch(() => { throw new Http(502); });
    return path.endsWith('/status') ? { Rpm: data.Rpm, IncludesKAnon: data.IncludesKAnon } : data;
  }

  async function api(req) {
    const { id, action } = req;
    const token = /^Bearer (.{20,200})$/.exec(req.auth ?? '')?.[1];
    if (!token) throw new Http(401);
    // L'identité d'abord : un inconnu ne doit pas pouvoir faire garder 25 Mo en mémoire.
    const known = v => v && timingSafeEqual(Buffer.from(v.token, 'hex'), sha(token));
    if (req.method === 'POST' && action === '') { if (!same(req.key, registrationKey)) throw new Http(403); }
    else if (!known(await store.load(id))) throw new Http(401);
    const input = req.method === 'POST' ? await req.body() : null;
    return store.exclusive(id, async box => {
      const v = await box.load();
      if (req.method === 'POST' && action === '') {
        if (v) throw new Http(409);
        if (!validHeader(input.header, id)) throw new Http(400);
        await box.save(fits({ token: sha(token).toString('hex'), seq: 1, header: { seq: 1, value: input.header }, records: {} }));
        return { seq: 1 };
      }
      // Même réponse pour un coffre absent ou un mauvais jeton.
      if (!known(v)) throw new Http(401);
      if (req.method === 'DELETE' && action === '') { await box.remove(); return {}; }
      if (req.method === 'POST' && action === 'rekey') {
        const { token: next, header, records } = input;
        if (!/^.{20,200}$/.test(str(next) ? next : '') || !validHeader(header, id) || !Array.isArray(records) || !records.every(r => r && validKey(r.key) && validRecord(r, r.key))) throw new Http(400);
        if (input.baseSeq !== v.seq) return { ok: false };
        const kept = {};
        // Les suppressions restent marquées, sinon un autre appareil renverrait l'élément supprimé.
        for (const [key, r] of Object.entries(v.records)) if (r.record === null) kept[key] = r;
        const w = { ...v, token: sha(next).toString('hex'), header: { seq: ++v.seq, value: header }, records: kept };
        for (const r of records) kept[r.key] = { seq: ++v.seq, record: r };
        w.seq = v.seq;
        await box.save(fits(w));
        return { ok: true };
      }
      if (action !== 'changes') throw new Http(404);
      if (req.method === 'GET') {
        const since = Number(req.since ?? 0);
        const changes = Object.entries(v.records).filter(([, r]) => r.seq > since).map(([key, r]) => ({ key, ...r })).sort((a, b) => a.seq - b.seq);
        return { seq: v.seq, header: v.header, changes };
      }
      if (req.method !== 'POST' || !Array.isArray(input.changes)) throw new Http(400);
      for (const c of input.changes) if (!validKey(c?.key) || !Number.isInteger(c.baseSeq) || !validRecord(c.record, c.key)) throw new Http(400);
      const out = { accepted: [], conflicts: [], headerSeq: null };
      if (input.header) {
        if (!validHeader(input.header.value, id)) throw new Http(400);
        if (input.header.baseSeq === v.header.seq) { v.header = { seq: ++v.seq, value: input.header.value }; out.headerSeq = v.seq; }
      }
      for (const { key, baseSeq, record } of input.changes) {
        if ((v.records[key]?.seq ?? 0) !== baseSeq) { out.conflicts.push(key); continue; }
        v.records[key] = { seq: ++v.seq, record };
        out.accepted.push({ key, seq: v.seq });
      }
      await box.save(fits(v));
      return out;
    });
  }

  return req => (req.action === 'breach' ? breach(req) : api(req));
}
