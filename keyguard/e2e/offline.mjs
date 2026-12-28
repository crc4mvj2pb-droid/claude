/** Application installable : ouverture serveur arrêté, et rien du coffre dans le cache. Prérequis : npm run build */
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addAccount, chromium, createVault, finish, go, master, shot, shownPassword, startServer, step, unlock } from './kit.mjs';

const PORT = 8796, url = `http://localhost:${PORT}/`, data = await mkdtemp(join(tmpdir(), 'kg-e2e-'));
let stop = await startServer(PORT, data, 'k');
const b = await chromium.launch(), ctx = await b.newContext(), p = await ctx.newPage(), pw = master();
ctx.setDefaultTimeout(12000);
const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (/Content Security Policy|manifest/i.test(m.text())) errors.push(m.text()); });
await step('installable selon le navigateur', async () => {
  await p.goto(url); await p.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await ctx.newCDPSession(p), { installabilityErrors: e } = await cdp.send('Page.getInstallabilityErrors');
  const bad = e.filter(x => x.errorId !== 'in-incognito'); if (bad.length) throw new Error(JSON.stringify(bad));
}, p);
await step('serveur arrêté : le coffre s’ouvre et se modifie', async () => {
  await createVault(p, pw); await addAccount(p, { name: 'Local', url: 'local.fr', username: 'moi', password: 'reste-ici', otp: 'JBSWY3DPEHPK3PXP' }); await shot(p, 'otp');
  if (!/^\d{3} \d{3}$/.test(await p.locator('.otp code').textContent())) throw new Error('code 2FA');
  stop(); await p.waitForTimeout(300); await p.reload(); await unlock(p, pw); await go(p, 'vault'); await p.locator('.accounts button', { hasText: 'Local' }).first().click();
  if (await shownPassword(p) !== 'reste-ici') throw new Error('contenu');
  await addAccount(p, { name: 'Hors ligne', url: 'b.fr', username: 'u', password: 'p-hors-ligne' });
}, p);
await step('le cache ne contient que les fichiers de l’application', async () => {
  const urls = await p.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url); return out; });
  const bad = urls.filter(u => !/\/(index\.html|app\.webmanifest|icon-192\.png|assets\/[\w.-]+)$/.test(u)); if (bad.length || urls.length < 4) throw new Error(JSON.stringify(urls));
}, p);
await step('serveur revenu : la page vient de lui, pas de la copie', async () => {
  stop = await startServer(PORT, data, 'k'); let served = false; ctx.on('response', r => { if (r.url() === url && r.fromServiceWorker()) served = true; });
  await p.evaluate(async () => { for (const k of await caches.keys()) await (await caches.open(k)).put(new URL('index.html', location.href), new Response('copie locale', { headers: { 'content-type': 'text/html' } })); });
  await p.goto('about:blank'); await p.goto(url); await p.getByText('Bon retour').waitFor(); if (!served) throw new Error('service worker absent');
}, p);
await step('erreurs de page', async () => { if (errors.length) throw new Error([...new Set(errors)].join('\n')); });
await b.close(); stop(); finish();
