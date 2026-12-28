/**
 * Extension dans Chromium. Construire d'abord avec les accès de test :
 *   KEYGUARD_E2E_HOSTS="http://127.0.0.1/*" npm run build:extension
 * Partie Nextcloud : NEXTCLOUD_URL, NEXTCLOUD_USER, NEXTCLOUD_PASSWORD (compte jetable, politique de mot de passe active).
 */
import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addAccount, chromium, createVault, finish, go, master, root, shot, shownPassword, step } from './kit.mjs';

const ext = `${root}/dist-extension`;
const ctx = await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(), 'kg-ext-')), { channel: 'chromium', viewport: { width: 1280, height: 900 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
const probe = await ctx.newPage(); await probe.goto('chrome://extensions');
const id = await probe.evaluate(() => document.querySelector('extensions-manager').shadowRoot.querySelector('extensions-item-list').shadowRoot.querySelector('extensions-item').id);
await probe.close();
const errors = [];
const app = await ctx.newPage(); app.on('pageerror', e => errors.push(e.message)); app.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });

const site = createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end('<form><input name="q" type="search"></form><form><input name="login"><input type="password" name="p"></form>'); });
await new Promise(ok => site.listen(0, '127.0.0.1', ok));
const siteUrl = `http://127.0.0.1:${site.address().port}/`;

const popupFill = async (page, name) => {
  const popup = await ctx.newPage();
  await popup.addInitScript(() => { window.close = () => { window.closed_ = true; }; });
  await page.bringToFront();
  await popup.goto(`chrome-extension://${id}/popup.html`); await page.bringToFront(); await popup.reload();
  await popup.locator('.popup :is(ul, p, .btn.primary)').first().waitFor();
  if (name) { await shot(popup, 'popup'); await popup.locator('li button', { hasText: name }).click(); await popup.waitForFunction(() => window.closed_ || document.querySelector('[role=status]')); }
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

const { NEXTCLOUD_URL: nc, NEXTCLOUD_USER: user, NEXTCLOUD_PASSWORD: first } = process.env;
if (!nc) console.log('--   Nextcloud non fourni : partie ignorée');
else {
  const login = async pw => (await fetch(`${nc}/ocs/v2.php/cloud/user`, { headers: { 'OCS-APIRequest': 'true', Authorization: `Basic ${Buffer.from(`${user}:${pw}`).toString('base64')}` } })).status;
  await step('Nextcloud : test de connexion', async () => { await addAccount(app, { name: 'Mon Nextcloud', url: nc, username: user, password: first, nextcloud: true }); await app.getByRole('button', { name: 'Tester la connexion' }).click(); await app.getByText('connexion réussie').waitFor(); }, app);
  let current = first;
  await step('Nextcloud : rotation réelle, vérifiée de l’extérieur', async () => {
    await app.getByRole('button', { name: 'Renouveler maintenant' }).click(); await app.getByRole('button', { name: 'Lancer la rotation' }).click();
    await app.locator('dialog .status.success').waitFor({ timeout: 30000 }); await shot(app, 'nextcloud'); await app.keyboard.press('Escape');
    const next = await shownPassword(app);
    const [n, o] = [await login(next), await login(current)];
    if (n !== 200 || o !== 401 || next === current) throw new Error(`nouveau ${n}, ancien ${o}`);
    current = next;
  }, app);
  await step('Nextcloud injoignable après l’envoi : incertain, puis retrouvé', async () => {
    // Le serveur reçoit et applique la demande, mais plus aucune réponse n'arrive à l'extension.
    let cut = false;
    await ctx.route(`${nc}/**`, async r => { if (cut) return r.abort(); if (r.request().method() === 'PUT') { cut = true; await r.fetch(); return r.abort(); } return r.continue(); });
    await app.getByRole('button', { name: 'Renouveler maintenant' }).click(); await app.getByRole('button', { name: 'Lancer la rotation' }).click();
    await app.locator('dialog .status.requires_action').waitFor({ timeout: 30000 });
    if (await login(current) !== 401) throw new Error('le serveur aurait dû appliquer le changement');
    await ctx.unroute(`${nc}/**`);
    await app.locator('dialog').getByRole('button', { name: 'Vérifier maintenant' }).click(); await app.locator('dialog .status.success').waitFor({ timeout: 30000 }); await app.keyboard.press('Escape');
    if (await login(await shownPassword(app)) !== 200) throw new Error('accès perdu');
  }, app);
}
await step('erreurs de page', async () => { if (errors.length) throw new Error([...new Set(errors)].join('\n')); });
await ctx.close(); site.close(); finish();
