/**
 * Extension dans Chromium. Construire d'abord avec les accès de test :
 *   KEYGUARD_E2E_HOSTS="http://127.0.0.1/*" npm run build:extension
 * Services réels (comptes jetables) : NEXTCLOUD_, MATRIX_, GRAFANA_ suivis de URL, USER et PASSWORD.
 */
import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addAccount, chromium, createVault, finish, go, master, root, shot, shownPassword, step } from './kit.mjs';

const ext = `${root}/dist-extension`;
const ctx = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), 'kg-ext-')), { channel: 'chromium', viewport: { width: 1280, height: 900 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
ctx.setDefaultTimeout(12000);
const probe = await ctx.newPage(); await probe.goto('chrome://extensions');
const id = await probe.evaluate(() => document.querySelector('extensions-manager').shadowRoot.querySelector('extensions-item-list').shadowRoot.querySelector('extensions-item').id);
await probe.close();
const errors = [];
const app = await ctx.newPage(); app.on('pageerror', e => errors.push(e.message)); app.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });

const site = createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end('<form><input name="q" type="search"></form><form><input name="login"><input type="password" name="p"></form>'); });
await new Promise(ok => site.listen(0, '127.0.0.1', ok));
const siteUrl = `http://127.0.0.1:${site.address().port}/`;

const popupFill = async (page, name, button) => {
  const popup = await ctx.newPage();
  await popup.addInitScript(() => { window.close = () => { window.closed_ = true; }; });
  await page.bringToFront();
  await popup.goto(`chrome-extension://${id}/popup.html`); await page.bringToFront(); await popup.reload();
  await popup.locator('.popup :is(ul, p, .btn.primary)').first().waitFor();
  if (name) { await shot(popup, 'popup'); const li = popup.locator('li', { hasText: name }); await (button ? li.getByRole('button', { name: button }) : li.locator('button').first()).click(); await popup.waitForFunction(() => window.closed_ || document.querySelector('[role=status]')); }
  const text = await popup.locator('.popup').textContent(); await popup.close(); return text;
};

await step('coffre dans l’extension', async () => { await app.goto(`chrome-extension://${id}/index.html`); await createVault(app, master()); }, app);
await step('remplissage au clic, hôte exact seulement', async () => {
  await addAccount(app, { name: 'Site test', url: siteUrl, username: 'camille', password: 'mot-de-passe-du-site' });
  const p = await ctx.newPage(); await p.goto(siteUrl); await popupFill(p, 'Site test');
  const v = await p.evaluate(() => [document.querySelector('[name=login]').value, document.querySelector('[name=p]').value, document.querySelector('[name=q]').value]);
  if (v.join() !== 'camille,mot-de-passe-du-site,') throw new Error(v.join());
  await p.goto(siteUrl.replace('127.0.0.1', 'localhost')); const t = await popupFill(p);
  if (/Site test/.test(t)) throw new Error('proposé sur un autre hôte'); await p.close(); await app.bringToFront();
}, app);
await step('un message qui ne vient pas de la fenêtre est ignoré', async () => {
  const other = await ctx.newPage(); await other.goto(`chrome-extension://${id}/index.html`);
  const r = await other.evaluate(h => Promise.race([chrome.runtime.sendMessage({ type: 'kg:find', host: h }).catch(() => null), new Promise(ok => setTimeout(() => ok(null), 800))]), new URL(siteUrl).host);
  await other.close(); if (r) throw new Error('réponse reçue');
}, app);

// --- Remplissage du changement : une page par façon d'écrire ce formulaire ---------------------------
const FORMS = {
  standard: ['<input type=password autocomplete=current-password><input type=password autocomplete=new-password><input type=password autocomplete=new-password>', 'ONN'],
  libelles: ['<label for=a>Mot de passe actuel</label><input id=a type=password><label for=b>Nouveau mot de passe</label><input id=b type=password><label for=c>Confirmer le nouveau mot de passe</label><input id=c type=password>', 'ONN'],
  muet: ['<input type=password><input type=password><input type=password>', 'ONN'],
  reinitialisation: ['<input name=new_password type=password><input name=confirm_password type=password>', 'NN'],
  sansConfirmation: ['<input name=old_password type=password><input name=new_password type=password>', 'ON'],
  douteux: ['<input type=password><input type=password>', '--', 'pas sûr'],
  connexion: ['<input name=login><input type=password name=password>', '--', 'Aucun formulaire de changement'],
  court: ['<input type=password autocomplete=current-password><input type=password autocomplete=new-password maxlength=12>', '--', 'limite les mots de passe à 12'],
};
let submitted = 0, live = 'ancien-mot-de-passe-1';
const shop = createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  if (req.method === 'POST') submitted++;
  const f = FORMS[req.url.slice(1)];
  res.end(f ? `<form method=post>${f[0]}<button>Valider</button></form>` : '');
});
await new Promise(ok => shop.listen(0, '127.0.0.1', ok));
const shopUrl = `http://127.0.0.1:${shop.address().port}/`;
await step('changement guidé : le nouveau mot de passe est préparé', async () => {
  await app.bringToFront(); await addAccount(app, { name: 'Boutique', url: shopUrl, username: 'camille', password: live });
  await app.getByRole('button', { name: 'Renouveler maintenant' }).click(); await app.getByRole('button', { name: 'Préparer le mot de passe' }).click();
  await app.locator('dialog').getByText('Remplir le changement').waitFor(); await shot(app, 'guided'); await app.keyboard.press('Escape');
}, app);
const next = await shownPassword(app, 1);
for (const [name, [, want, message]] of Object.entries(FORMS)) await step(`formulaire « ${name} »`, async () => {
  const p = await ctx.newPage(); await p.goto(shopUrl + name);
  const said = await popupFill(p, 'Boutique', 'Remplir le changement');
  const got = await p.evaluate(() => [...document.querySelectorAll('input[type=password]')].map(e => e.value));
  await p.close();
  const sign = got.map(v => (v === live ? 'O' : v === next ? 'N' : v ? '?' : '-')).join('');
  if (sign !== want && !(want === '--' && /^-+$/.test(sign))) throw new Error(sign);
  if (message && !said.includes(message)) throw new Error(said);
}, app);
await step('jamais validé à la place de l’utilisateur, ni compté comme réussi', async () => {
  if (submitted) throw new Error('formulaire envoyé'); await app.bringToFront();
  await app.getByRole('button', { name: 'Le nouveau fonctionne' }).waitFor();
  if (await shownPassword(app) !== live) throw new Error('ancien mot de passe perdu');
}, app);
await step('code 2FA : rempli dans le champ prévu, jamais ailleurs', async () => {
  const site = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(q.url === '/code' ? '<input name=q><input autocomplete=one-time-code>' : '<input name=promo_code>'); });
  await new Promise(ok => site.listen(0, '127.0.0.1', ok)); const at = `http://127.0.0.1:${site.address().port}/`;
  await addAccount(app, { name: 'Avec 2FA', url: at, username: 'c', password: 'x-y-z', otp: 'JBSW Y3DP EHPK 3PXP' });
  const p = await ctx.newPage(); await p.goto(at + 'code'); await popupFill(p, 'Avec 2FA', 'Remplir le code 2FA');
  const v = await p.evaluate(() => [...document.querySelectorAll('input')].map(e => e.value)); if (v[0] || !/^\d{6}$/.test(v[1])) throw new Error(v.join());
  await p.goto(at); const said = await popupFill(p, 'Avec 2FA', 'Remplir le code 2FA'); if (await p.locator('input').inputValue() || !/Code actuel : \d{6}/.test(said)) throw new Error(said);
  await p.close(); site.close(); await app.bringToFront();
}, app);
shop.close();

// --- Services réels, s'ils sont fournis : <NOM>_URL, <NOM>_USER, <NOM>_PASSWORD ------------------------
const json = { 'content-type': 'application/json' }, basic = (u, p) => ({ Authorization: `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}` });
const SERVICES = {
  nextcloud: { login: async (u, n, p) => (await fetch(`${u}/ocs/v2.php/cloud/user`, { headers: { 'OCS-APIRequest': 'true', ...basic(n, p) } })).status === 200, change: r => r.method() === 'PUT' },
  matrix: { login: async (u, n, p) => (await fetch(`${u}/_matrix/client/v3/login`, { method: 'POST', headers: json, body: JSON.stringify({ type: 'm.login.password', identifier: { type: 'm.id.user', user: n }, password: p }) })).status === 200, change: r => r.url().endsWith('/account/password') && /"auth"/.test(r.postData() ?? '') },
  grafana: { login: async (u, n, p) => (await fetch(`${u}/api/user`, { headers: basic(n, p) })).status === 200, change: r => r.method() === 'PUT' },
};
for (const [id, s] of Object.entries(SERVICES)) {
  const [url, user, first] = ['URL', 'USER', 'PASSWORD'].map(k => process.env[`${id.toUpperCase()}_${k}`]);
  if (!url) { console.log(`--   ${id} non fourni : partie ignorée`); continue; }
  let current = first;
  await step(`${id} : test de connexion`, async () => { await addAccount(app, { name: `Mon ${id}`, url, username: user, password: first, connector: id }); await app.getByRole('button', { name: 'Tester la connexion' }).click(); await app.getByText('connexion réussie').waitFor(); }, app);
  await step(`${id} : rotation réelle, vérifiée de l’extérieur`, async () => {
    await app.getByRole('button', { name: 'Renouveler maintenant' }).click(); await app.getByRole('button', { name: 'Lancer la rotation' }).click();
    await app.locator('dialog .status.success').waitFor({ timeout: 30000 }); await shot(app, id); await app.keyboard.press('Escape');
    const next = await shownPassword(app), opens = await s.login(url, user, next), stale = await s.login(url, user, current);
    if (!opens || stale || next === current) throw new Error(`nouveau ${opens}, ancien ${stale}`);
    current = next;
  }, app);
  await step(`${id} injoignable après l’envoi : incertain, puis retrouvé`, async () => {
    // Le serveur reçoit et applique la demande, mais plus aucune réponse n'arrive à l'extension.
    let cut = false;
    await ctx.route(`${url}/**`, async r => { if (cut) return r.abort(); if (s.change(r.request())) { cut = true; await r.fetch(); return r.abort(); } return r.continue(); });
    await app.getByRole('button', { name: 'Renouveler maintenant' }).click(); await app.getByRole('button', { name: 'Lancer la rotation' }).click();
    await app.locator('dialog .status.requires_action').waitFor({ timeout: 30000 });
    if (await s.login(url, user, current)) throw new Error('le serveur aurait dû appliquer le changement');
    await ctx.unroute(`${url}/**`);
    await app.locator('dialog').getByRole('button', { name: 'Vérifier maintenant' }).click(); await app.locator('dialog .status.success').waitFor({ timeout: 30000 }); await app.keyboard.press('Escape');
    if (!await s.login(url, user, await shownPassword(app))) throw new Error('accès perdu');
  }, app);
}
await step('erreurs de page', async () => { if (errors.length) throw new Error([...new Set(errors)].join('\n')); });
await ctx.close(); site.close(); finish();
