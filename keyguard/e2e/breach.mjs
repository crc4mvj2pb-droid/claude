/**
 * Surveillance des fuites, de bout en bout : navigateur, serveur relais, et un FAUX Have I Been Pwned local,
 * pour que le test soit reproductible et n'envoie rien dehors. Prérequis : npm run build
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addAccount, chromium, createVault, finish, go, master, shot, startServer, step } from './kit.mjs';

const sha1 = s => createHash('sha1').update(s).digest('hex').toUpperCase();
const LEAKED = 'mot-de-passe-qui-a-fui', emails = [];
const hibp = createServer((q, r) => {
  if (q.headers['hibp-api-key'] !== 'cle') { r.statusCode = 401; return r.end(); }
  if (q.url.endsWith('/status')) return r.end('{"Rpm":6000,"IncludesKAnon":false}');
  emails.push(decodeURIComponent(q.url.split('/').pop()));
  if (q.url.includes('moi')) return r.end('[{"Name":"SiteTouche"},{"Name":"Ailleurs"}]');
  r.statusCode = 404; r.end();
});
await new Promise(ok => hibp.listen(0, '127.0.0.1', ok));
const PORT = 8793, url = `http://127.0.0.1:${PORT}/`;
const stop = await startServer(PORT, await mkdtemp(join(tmpdir(), 'kg-e2e-')), 'cle-de-test-locale', { KEYGUARD_HIBP_KEY: 'cle', KEYGUARD_HIBP_API: `http://127.0.0.1:${hibp.address().port}` });
const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const outside = [], errors = [];
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
await ctx.route(/^https:/, async r => {
  outside.push(r.request().url());
  if (r.request().url().includes('/range/')) return r.fulfill({ headers: cors, body: `${sha1(LEAKED).slice(5)}:1234\r\n${'0'.repeat(35)}:0` });
  const b = (Name, Title, Domain, BreachDate, x = {}) => ({ Name, Title, Domain, BreachDate, AddedDate: `${BreachDate}T00:00:00Z`, DataClasses: ['Email addresses', 'Passwords'], IsVerified: true, ...x });
  return r.fulfill({ headers: cors, json: [b('SiteTouche', 'Site Touché', 'touche.fr', '2024-03-10'), b('Ailleurs', 'Forum Ailleurs', 'ailleurs.example', '2019-01-02')] });
});
const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const btn = n => p.getByRole('button', { name: n }), row = n => p.locator('.expo-list > li', { hasText: n });
const count = l => p.locator('.levels button', { hasText: l }).locator('strong').textContent();

await step('préparation', async () => {
  await p.goto(url); await createVault(p, master());
  await addAccount(p, { name: 'Site touché', url: 'touche.fr', username: 'moi@exemple.fr', password: 'vG7#kPq2!xLm9@Tz' });
  await addAccount(p, { name: 'Vitrine', url: 'expose.fr', username: 'autre@exemple.fr', password: LEAKED });
  await addAccount(p, { name: 'Tranquille', url: 'tranquille.fr', username: 'pseudo', password: 'Rw4$nHb8%cYd3&Js' });
  await go(p, 'security'); await p.getByText('Aucune analyse effectuée').waitFor(); if (await count('Safe') !== '0') throw new Error('safe sans analyse');
}, p);
await step('analyse sans adresses', async () => {
  await btn('Analyser maintenant').click(); await p.getByText('Analyse terminée').waitFor();
  const got = [await count('Compromised'), await count('Warning'), await count('Safe')].join(); if (got !== '1,1,1') throw new Error(got);
  await row('Vitrine').getByText('apparaît 1 234 fois', { exact: false }).or(row('Vitrine').getByText(/apparaît 1.234 fois/)).first().waitFor();
  if (emails.length) throw new Error('adresse envoyée sans accord');
}, p);
await step('adresses par le relais', async () => {
  await go(p, 'preferences'); await p.locator('.set-row', { hasText: 'Synchronisation' }).getByRole('button', { name: 'Activer' }).click();
  await p.getByLabel('Clé d’enregistrement').fill('cle-de-test-locale'); await p.locator('dialog').getByRole('button', { name: 'Activer' }).click(); await p.getByText('À jour').waitFor();
  await p.getByRole('switch', { name: 'Vérifier mes adresses e-mail' }).click(); await shot(p, 'consent'); await p.locator('dialog').getByRole('button', { name: 'Activer' }).click(); await p.locator('dialog').waitFor({ state: 'detached' });
  await go(p, 'security'); await btn('Analyser maintenant').click(); await row('Site touché').getByText('Votre adresse figure dans la fuite').waitFor();
  await p.locator('.block header .btn.primary:not([disabled])').waitFor();
  if (emails.sort().join() !== 'autre@exemple.fr,moi@exemple.fr') throw new Error(emails.join());
  await p.waitForTimeout(300); await shot(p, 'monitor'); await p.locator('.ops summary', { hasText: 'moi@exemple.fr' }).click(); await p.getByText('Forum Ailleurs').waitFor(); await p.locator('main').evaluate(m => m.scrollTo(0, 9999)); await p.waitForTimeout(200); await shot(p, 'monitor2');
}, p);
await step('Add to next rotation', async () => {
  await row('Site touché').getByRole('button', { name: 'Add to next rotation' }).click(); await row('Site touché').getByText('Prévu dans la rotation du').waitFor(); await shot(p, 'queued');
  await go(p, 'rotation'); await p.locator('.plan-row', { hasText: 'Site touché' }).getByText('ajouté').waitFor();
  await go(p, 'security'); await row('Site touché').getByRole('button', { name: 'Retirer' }).click(); await row('Site touché').getByRole('button', { name: 'Add to next rotation' }).waitFor();
}, p);
await step('rotation immédiate : garde les deux mots de passe', async () => {
  await row('Vitrine').getByRole('button', { name: 'Lancer maintenant' }).click(); await btn('Préparer le mot de passe').click(); await p.locator('dialog .status.requires_action').waitFor(); await p.keyboard.press('Escape');
  await row('Vitrine').getByRole('button', { name: 'Résoudre la rotation en attente' }).waitFor();
}, p);
await step('fiche du compte et « déjà changé »', async () => {
  await go(p, 'vault'); await p.locator('.accounts button', { hasText: 'Site touché' }).first().click(); await p.waitForTimeout(300); await shot(p, 'monitor-detail');
  await btn('Déjà changé depuis').click(); await btn('Oui, je l’ai changé depuis').click(); await btn('Rétablir l’alerte').waitFor();
}, p);
for (const w of [390, 720]) await step(`largeur ${w}`, async () => {
  await p.setViewportSize({ width: w, height: 844 }); await go(p, 'security'); await p.waitForTimeout(300); await shot(p, `monitor-${w}`);
  const over = await p.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth - m.clientWidth; }); if (over > 0) throw new Error(`débordement ${over}`);
}, p);
await step('rien d’autre n’est sorti', async () => {
  const bad = outside.filter(u => !/^https:\/\/api\.pwnedpasswords\.com\/range\/[0-9A-F]{5}$/.test(u) && u !== 'https://haveibeenpwned.com/api/v3/breaches'); if (bad.length) throw new Error(bad.join('\n'));
  if (errors.length) throw new Error([...new Set(errors)].join('\n'));
});
await browser.close(); stop(); hibp.close(); finish();
