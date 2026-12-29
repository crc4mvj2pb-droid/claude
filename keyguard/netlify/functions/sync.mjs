/**
 * Synchronisation sur Netlify. Sans KEYGUARD_REGISTRATION_KEY (16 caractères au moins), elle reste fermée.
 * Seul qui connaît cette clé peut y créer un coffre ; le serveur ne reçoit que des données chiffrées.
 */
import { getDatabase } from '@netlify/database';
import { createApi, Http } from '../../server/api.mjs';
import { pgStore } from '../../server/pg-store.mjs';
import SECURITY from '../../server/security-headers.json' with { type: 'json' };

const MAX = 6_000_000; // limite de Netlify pour une requête
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
let api;
function ready() {
  const registrationKey = Netlify.env.get('KEYGUARD_REGISTRATION_KEY') ?? '';
  if (registrationKey.length < 16) throw new Http(503);
  if (api) return api;
  const { pool } = getDatabase();
  pool.on('error', () => undefined); // la base s'endort : la connexion inactive tombe, le pool en ouvre une autre
  return api = createApi({ store: pgStore(pool), registrationKey, maxVault: 5_500_000, // la réponse la plus longue doit tenir dans la même limite
     hibpKey: Netlify.env.get('KEYGUARD_HIBP_KEY') });
}

export default async (req, context) => {
  const send = (status, data, extra) => new Response(JSON.stringify(data), { status, headers: { ...SECURITY, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } });
  try {
    const { id, action = '' } = context.params;
    if (!ID.test(id)) throw new Http(404);
    return send(200, await ready()({
      method: req.method, id, action, auth: req.headers.get('authorization'), key: req.headers.get('x-registration-key') ?? '', since: new URL(req.url).searchParams.get('since'),
      body: async () => { const t = await req.text(); if (t.length > MAX) throw new Http(413); try { return JSON.parse(t); } catch { throw new Http(400); } },
    }));
  } catch (e) {
    const status = e instanceof Http ? e.status : 500;
    if (status === 500) console.error('erreur interne', e.code ?? e.name); // jamais le contenu de la requête
    return send(status, { error: status }, e.headers);
  }
};

export const config = {
  path: ['/api/v1/vaults/:id', '/api/v1/vaults/:id/:action'],
  method: ['GET', 'POST', 'DELETE'],
  // Un appareil interroge le serveur une fois par minute : cela laisse de la marge, pas de quoi épuiser le compte.
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 100 },
};
