#!/usr/bin/env node
/**
 * Serveur de synchronisation KEYGUARD, à héberger soi-même. Aucune dépendance.
 * Il sert l'application (dist/) et conserve des enregistrements déjà chiffrés : il ne reçoit jamais
 * de mot de passe maître, de clé, ni de donnée lisible (seule exception, facultative : KEYGUARD_HIBP_KEY).
 *
 *   KEYGUARD_REGISTRATION_KEY  clé demandée pour créer un coffre (16 caractères au moins ; générée et affichée si absente)
 *   KEYGUARD_HIBP_KEY          facultatif : clé d'API Have I Been Pwned, pour vérifier les adresses e-mail depuis le web.
 *                              Le serveur voit alors passer ces adresses (ou 6 caractères de leur empreinte), sans les noter.
 *   KEYGUARD_DATA (./keyguard-data)   PORT (8787)   HOST (127.0.0.1)
 *
 * Exposez-le derrière un proxy HTTPS : l'application refuse http:// ailleurs qu'en local.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BODY = 25 * 1024 * 1024;
const COLLECTIONS = new Set(['accounts', 'operations', 'events', 'notifications', 'settings', 'devices', 'monitor']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const SECURITY = JSON.parse(readFileSync(new URL('./security-headers.json', import.meta.url), 'utf8'));

const sha = s => createHash('sha256').update(s).digest();
const same = (a, b) => timingSafeEqual(sha(a), sha(b));
const str = (v, max = 4096) => typeof v === 'string' && v.length <= max;
class Http extends Error { constructor(status) { super(String(status)); this.status = status; } }

const validHeader = (h, id) => h && h.value?.vaultId === id && str(h.sealed?.iv) && str(h.sealed?.ct, 20000) && str(h.value?.wraps?.master?.ct) && str(h.value?.kdf?.salt);
const validKey = k => str(k, 200) && COLLECTIONS.has(k.split('/')[0]) && /^[a-z]+\/[A-Za-z0-9-]+$/.test(k);
const validRecord = (r, key) => r === null || (r && r.key === key && `${r.collection}/${r.id}` === key && Number.isInteger(r.rev) && Number.isFinite(r.updatedAt) && str(r.iv, 64) && str(r.ct, 5_000_000));

export function createKeyguardServer({ dataDir, registrationKey, webRoot, hibpKey, hibpApi = 'https://haveibeenpwned.com/api/v3' }) {
  const locks = new Map();
  /** Une opération à la fois par coffre : la comparaison de version et l'écriture sont indivisibles. */
  const exclusive = (id, fn) => {
    const p = (locks.get(id) ?? Promise.resolve()).then(fn, fn);
    const tail = p.catch(() => {}).then(() => { if (locks.get(id) === tail) locks.delete(id); });
    locks.set(id, tail);
    return p;
  };
  const file = id => join(dataDir, `${id}.json`);
  const load = async id => { try { return JSON.parse(await readFile(file(id), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  const save = async (id, v) => {
    await mkdir(dataDir, { recursive: true, mode: 0o700 });
    const tmp = `${file(id)}.${randomBytes(6).toString('hex')}.tmp`;
    const f = await open(tmp, 'w', 0o600);
    try { await f.writeFile(JSON.stringify(v)); await f.sync(); } finally { await f.close(); }
    await rename(tmp, file(id));
  };
  const body = async req => {
    const parts = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > MAX_BODY) throw new Http(413); parts.push(c); }
    try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new Http(400); }
  };

  /** Relais vers Have I Been Pwned, réservé aux appareils d'un coffre enregistré. Rien n'est conservé ni journalisé. */
  async function breach(req, id) {
    const token = /^Bearer (.{20,200})$/.exec(req.headers.authorization ?? '')?.[1];
    const v = token && await load(id);
    if (!v || !timingSafeEqual(Buffer.from(v.token, 'hex'), sha(token))) throw new Http(401);
    if (!hibpKey) throw new Http(501);
    let path = '/subscription/status';
    if (req.method === 'POST') {
      const q = await body(req);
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

  async function api(req, id, action, url) {
    const token = /^Bearer (.{20,200})$/.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw new Http(401);
    // L'identité d'abord : un inconnu ne doit pas pouvoir faire garder 25 Mo en mémoire.
    const known = v => v && timingSafeEqual(Buffer.from(v.token, 'hex'), sha(token));
    if (req.method === 'POST' && action === '') { if (!same(String(req.headers['x-registration-key'] ?? ''), registrationKey)) throw new Http(403); }
    else if (!known(await load(id))) throw new Http(401);
    const input = req.method === 'POST' ? await body(req) : null;
    return exclusive(id, async () => {
      const v = await load(id);
      if (req.method === 'POST' && action === '') {
        if (v) throw new Http(409);
        if (!validHeader(input.header, id)) throw new Http(400);
        await save(id, { token: sha(token).toString('hex'), seq: 1, header: { seq: 1, value: input.header }, records: {} });
        return { seq: 1 };
      }
      // Même réponse pour un coffre absent ou un mauvais jeton.
      if (!known(v)) throw new Http(401);
      if (req.method === 'DELETE' && action === '') { await rm(file(id)); return {}; }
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
        await save(id, w);
        return { ok: true };
      }
      if (action !== 'changes') throw new Http(404);
      if (req.method === 'GET') {
        const since = Number(url.searchParams.get('since') ?? 0);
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
      await save(id, v);
      return out;
    });
  }

  async function page(url) {
    try {
      const rel = normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '') || 'index.html';
      if (rel.startsWith('..')) throw new Http(404);
      return { data: await readFile(join(webRoot, rel)), type: TYPES[extname(rel)] ?? 'application/octet-stream' }; } catch { throw new Http(404); }
  }

  return createServer(async (req, res) => {
    const send = (status, type, data, extra = {}) => { res.writeHead(status, { ...SECURITY, 'Content-Type': type, ...extra }); res.end(req.method === 'HEAD' ? undefined : data); };
    try {
      const url = new URL(req.url, 'http://x');
      const m = /^\/api\/v1\/vaults\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\/([a-z]+))?$/.exec(url.pathname);
      if (m) return send(200, 'application/json', JSON.stringify(m[2] === 'breach' ? await breach(req, m[1]) : await api(req, m[1], m[2] ?? '', url)), { 'Cache-Control': 'no-store' });
      const read = req.method === 'GET' || req.method === 'HEAD';
      if (read && url.pathname === '/healthz') return send(200, 'text/plain; charset=utf-8', 'ok', { 'Cache-Control': 'no-store' });
      if (url.pathname.startsWith('/api/') || !read || !webRoot) throw new Http(404);
      const f = await page(url);
      return send(200, f.type, f.data, { 'Cache-Control': url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
    } catch (e) {
      const status = e instanceof Http ? e.status : 500;
      if (status === 500) console.error('erreur interne', e.code ?? e.name); // jamais le contenu de la requête
      send(status, 'application/json', JSON.stringify({ error: status }), { ...e.headers, ...(!req.complete && { Connection: 'close' }) });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const given = process.env.KEYGUARD_REGISTRATION_KEY;
  if (given && given.length < 16) { console.error('KEYGUARD_REGISTRATION_KEY : 16 caractères au minimum, tirés au hasard. Par exemple : openssl rand -base64 24'); process.exit(1); }
  const registrationKey = given || randomBytes(18).toString('base64url');
  const port = Number(process.env.PORT ?? 8787), host = process.env.HOST ?? '127.0.0.1';
  const server = createKeyguardServer({ dataDir: process.env.KEYGUARD_DATA ?? 'keyguard-data', registrationKey, hibpKey: process.env.KEYGUARD_HIBP_KEY, hibpApi: process.env.KEYGUARD_HIBP_API, webRoot: fileURLToPath(new URL('../dist', import.meta.url)) })
    .listen(port, host, () => {
      console.log(`KEYGUARD : http://${host}:${port}`);
      if (!given) console.log(`Clé d'enregistrement (cette session) : ${registrationKey}`);
    });
  // Laisse finir l'écriture en cours, puis s'arrête (docker stop, systemd).
  for (const s of ['SIGTERM', 'SIGINT']) process.once(s, () => { server.close(() => process.exit(0)); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref(); });
}
