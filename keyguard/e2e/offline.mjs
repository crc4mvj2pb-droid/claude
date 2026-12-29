/** Application installable : ouverture serveur arrêté, et rien du coffre dans le cache. Prérequis : npm run build */
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addAccount, chromium, createVault, finish, go, master, root, shot, shownPassword, startServer, step, unlock } from './kit.mjs';

const PORT = 8796, url = `http://localhost:${PORT}/`, data = await mkdtemp(join(tmpdir(), 'kg-e2e-'));
let stop = await startServer(PORT, data, 'cle-de-test-locale');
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
  stop = await startServer(PORT, data, 'cle-de-test-locale'); let served = false; ctx.on('response', r => { if (r.url() === url && r.fromServiceWorker()) served = true; });
  await p.evaluate(async () => { for (const k of await caches.keys()) await (await caches.open(k)).put(new URL('index.html', location.href), new Response('copie locale', { headers: { 'content-type': 'text/html' } })); });
  await p.goto('about:blank'); await p.goto(url); await p.getByText('Bon retour').waitFor(); if (!served) throw new Error('service worker absent');
}, p);
await step('nouvelle version : annoncée, puis chargée au clic seulement', async () => {
  const banner = p.locator('.update'); if (await banner.count()) throw new Error('annonce sans nouvelle version');
  const file = `${root}/dist/sw.js`, before = await readFile(file, 'utf8');
  try { await writeFile(file, before.replace(/keyguard-[0-9a-f]{16}/, 'keyguard-essai')); await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update()); await banner.getByText('Une nouvelle version est prête').waitFor(); await shot(p, 'update'); }
  finally { await writeFile(file, before); }
  await banner.getByRole('button', { name: 'Recharger' }).click(); await p.getByText('Bon retour').waitFor(); if (await banner.count()) throw new Error('toujours affichée');
}, p);
await step('rappel de sauvegarde, jusqu’à l’export', async () => {
  await unlock(p, pw); await go(p, 'dashboard'); await p.locator('.reminder').waitFor(); await shot(p, 'reminder'); await p.locator('.reminder').getByRole('button', { name: 'Sauvegarder' }).click();
  await p.getByRole('button', { name: 'Exporter' }).click(); await p.getByText('Sauvegarde prête').waitFor(); await p.keyboard.press('Escape');
  await go(p, 'dashboard'); await p.locator('.overview').waitFor(); if (await p.locator('.reminder').count()) throw new Error('rappel encore là');
}, p);
await step('pages légales, en-têtes et page absente', async () => {
  const get = async (f, o) => { const r = await fetch(url + f, o); return [r.status, r.headers, await r.text()]; };
  const [s1, h, t] = await get('confidentialite.html'); if (s1 !== 200 || !t.includes('Have I Been Pwned') || !/frame-ancestors 'none'/.test(h.get('content-security-policy')) || h.get('x-content-type-options') !== 'nosniff') throw new Error('confidentialité');
  const [s2, , l] = await get('licences.txt'); for (const n of ['react', 'three', 'hash-wasm', 'geist']) if (s2 !== 200 || !l.includes(n)) throw new Error(`licence ${n}`);
  for (const [f, want] of [['healthz', 200], ['absent.html', 404], ['%E0%A4%A', 404], ['..%2f..%2fpackage.json', 404], ['api/v1/x', 404]]) { const [s] = await get(f); if (s !== want) throw new Error(`${f} : ${s}`); }
  const [s3, , head] = await get('', { method: 'HEAD' }); if (s3 !== 200 || head) throw new Error('HEAD');
}, p);
await step('erreur d’affichage : écran de secours, sans détail sensible', async () => {
  // Une date impossible fait échouer le rendu, comme le ferait un défaut de l'application.
  await p.evaluate(() => { Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { get() { throw new RangeError('contenu-interne'); } }); });
  await go(p, 'preferences'); await p.getByText('KEYGUARD s’est arrêté').waitFor(); await shot(p, 'boundary'); const text = await p.locator('body').textContent(); if (/contenu-interne/.test(text)) throw new Error('détail affiché'); errors.length = 0;
  await p.getByRole('button', { name: 'Recharger' }).click(); await p.getByText('Bon retour').waitFor();
}, p);
await step('erreurs de page', async () => { if (errors.length) throw new Error([...new Set(errors)].join('\n')); });
await b.close(); stop(); finish();
