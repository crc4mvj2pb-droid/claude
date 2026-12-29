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
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi, Http, MAX_BODY } from './api.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
const SECURITY = JSON.parse(readFileSync(new URL('./security-headers.json', import.meta.url), 'utf8'));

/** Un fichier par coffre, remplacé d'un bloc. */
function fileStore(dataDir) {
  const locks = new Map();
  const alone = (id, fn) => {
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
  return { load, exclusive: (id, fn) => alone(id, () => fn({ load: () => load(id), save: v => save(id, v), remove: () => rm(file(id)) })) };
}
const readBody = async req => {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX_BODY) throw new Http(413); parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw new Http(400); }
};

export function createKeyguardServer({ dataDir, store = fileStore(dataDir), webRoot, ...options }) {
  const api = createApi({ store, ...options });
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
      if (m) return send(200, 'application/json', JSON.stringify(await api({ method: req.method, id: m[1], action: m[2] ?? '', auth: req.headers.authorization, key: String(req.headers['x-registration-key'] ?? ''), since: url.searchParams.get('since'), body: () => readBody(req) })), { 'Cache-Control': 'no-store' });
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
