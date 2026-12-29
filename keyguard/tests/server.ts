/** Serveur de test. Avec KEYGUARD_TEST_DB (adresse d'une base Postgres jetable), les mêmes tests passent par la fonction Netlify. */
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
// @ts-expect-error module JavaScript sans types
import { createKeyguardServer } from '../server/keyguard-server.mjs';

export const DB = process.env.KEYGUARD_TEST_DB;
export async function syncServer(o: { dataDir: string; registrationKey: string; webRoot: null }): Promise<Server> {
  if (!DB) return createKeyguardServer(o) as Server;
  (globalThis as unknown as { Netlify: unknown }).Netlify = { env: { get: (k: string) => ({ KEYGUARD_REGISTRATION_KEY: o.registrationKey, NETLIFY_DB_URL: DB } as Record<string, string>)[k] } };
  const { getDatabase } = await import('@netlify/database');
  await getDatabase().pool.query(await readFile(new URL('../netlify/database/migrations/20261229170000_create_vaults.sql', import.meta.url), 'utf8')).catch((e: { code?: string }) => { if (e.code !== '23505') throw e; });
  // @ts-expect-error module JavaScript sans types
  const { default: handler } = await import('../netlify/functions/sync.mjs') as { default: (r: Request, c: object) => Promise<Response> };
  return createServer(async (req, res) => {
    const parts: Buffer[] = []; for await (const c of req) parts.push(c as Buffer);
    const url = new URL(req.url!, 'http://localhost'), [, , , , id, action] = url.pathname.split('/');
    const r = await handler(new Request(url, { method: req.method!, headers: req.headers as Record<string, string>, ...(parts.length && { body: Buffer.concat(parts) }) }), { params: { id, ...(action && { action }) } });
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text());
  });
}

/** Ce que le serveur garde vraiment pour ce coffre, tel quel. */
export async function rawVault(dir: string, id: string): Promise<string> {
  if (!DB) return readFile(`${dir}/${id}.json`, 'utf8');
  const { getDatabase } = await import('@netlify/database');
  return (await getDatabase().pool.query('SELECT data FROM vaults WHERE id = $1', [id])).rows[0].data as string;
}
