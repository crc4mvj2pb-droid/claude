/** Deux navigateurs, un vrai serveur. Prérequis : npm run build */
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addAccount, chromium, createVault, finish, go, master, shot, shownPassword, startServer, step, unlock } from './kit.mjs';

const PORT = 8791, KEY = 'cle-de-test-locale', url = `http://127.0.0.1:${PORT}/`;
const stop = await startServer(PORT, await mkdtemp(join(tmpdir(), 'kg-e2e-')), KEY);
const browser = await chromium.launch();
const errors = [];
const device = async () => { const c = await browser.newContext({ viewport: { width: 1280, height: 860 } }); c.setDefaultTimeout(12000); const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); await p.goto(url); return p; };
const pw = master(), a = await device(), b = await device();
const sync = async p => { await go(p, 'preferences'); await p.getByRole('button', { name: 'Synchroniser' }).click(); await p.waitForTimeout(500); await p.getByText('À jour').waitFor(); };
const edit = async (p, value) => { await go(p, 'vault'); await p.locator('.accounts button', { hasText: 'Partagé' }).first().click(); await p.locator('.detail').getByRole('button', { name: 'Modifier' }).click(); await p.locator('dialog .pw-input input').fill(value); await p.getByRole('button', { name: 'Enregistrer' }).click(); await p.locator('dialog').waitFor({ state: 'detached' }); };

await step('activer sur le premier appareil', async () => {
  await createVault(a, pw);
  await addAccount(a, { name: 'Partagé', url: 'partage.fr', username: 'moi', password: 'initial-mot-de-passe' });
  await go(a, 'preferences'); await a.locator('.set-row', { hasText: 'Synchronisation' }).getByRole('button', { name: 'Activer' }).click();
  await a.getByLabel('Clé d’enregistrement').fill('fausse'); await a.locator('dialog').getByRole('button', { name: 'Activer' }).click();
  await a.getByText('a refusé l’accès').waitFor();
  await a.getByLabel('Clé d’enregistrement').fill(KEY); await a.locator('dialog').getByRole('button', { name: 'Activer' }).click();
  await a.getByText('À jour').waitFor(); await shot(a, 'sync');
}, a);
await step('relier le second', async () => {
  await a.getByRole('button', { name: 'Afficher le code' }).click(); const code = await a.locator('dialog textarea').inputValue(); await a.keyboard.press('Escape');
  await b.getByRole('button', { name: 'Relier à un autre appareil' }).click(); await b.getByLabel('Code d’appairage').fill(code); await b.getByRole('button', { name: 'Relier' }).click();
  await unlock(b, pw); await go(b, 'vault'); await b.locator('.accounts b', { hasText: 'Partagé' }).waitFor();
}, b);
await step('conflit : les deux mots de passe survivent', async () => {
  await a.context().setOffline(true); await b.context().setOffline(true);
  await edit(a, 'choisi-sur-a'); await a.waitForTimeout(20); await edit(b, 'choisi-sur-b');
  await a.context().setOffline(false); await sync(a);
  await b.context().setOffline(false); await sync(b);
  await go(b, 'vault'); await b.getByText('modifié sur deux appareils').waitFor(); await shot(b, 'conflict');
  const got = [await shownPassword(b, 0), await shownPassword(b, 1)].sort();
  if (got.join() !== 'choisi-sur-a,choisi-sur-b') throw new Error(got.join());
}, b);
await step('résolution propagée', async () => {
  await b.getByRole('button', { name: 'Le nouveau fonctionne' }).click(); await b.getByRole('button', { name: 'Oui, je me suis connecté avec' }).click(); await b.locator('dialog').waitFor({ state: 'detached' });
  const kept = await shownPassword(b); await sync(b); await sync(a); await go(a, 'vault');
  if (await shownPassword(a) !== kept) throw new Error('divergence');
}, a);
await step('appareil perdu : exclu ; appareil gardé : relié, sans rien perdre', async () => {
  await go(b, 'vault');
  await edit(b, 'saisi-hors-ligne'); // pas encore envoyé quand la clé change
  await b.context().setOffline(true);
  await go(a, 'preferences'); await a.getByRole('button', { name: 'Exclure' }).click(); await shot(a, 'rekey');
  await a.locator('dialog input').fill(pw); await a.getByRole('button', { name: 'Changer la clé du coffre' }).click();
  await a.getByText('La clé du coffre a changé').waitFor(); await a.getByRole('button', { name: 'Je l’ai noté' }).click();
  const code = await a.locator('dialog textarea').inputValue(); await shot(a, 'rekey-next'); await a.getByRole('button', { name: 'Terminer' }).click(); await a.getByText('À jour').waitFor();
  await b.context().setOffline(false); await go(b, 'preferences'); await b.getByRole('button', { name: 'Synchroniser' }).click(); await b.getByText('a refusé l’accès').waitFor();
  await b.getByRole('button', { name: 'Relier', exact: true }).click(); await b.locator('dialog textarea').fill(code); await b.locator('dialog .pw-input input').fill(pw); await b.locator('dialog').getByRole('button', { name: 'Relier' }).click();
  await b.getByText('Appareil relié').waitFor(); await go(b, 'vault'); const mine = [await shownPassword(b), await b.locator('.detail').innerText()]; if (mine[0] !== 'saisi-hors-ligne') throw new Error('changement local perdu : ' + JSON.stringify(mine));
  await sync(b); await sync(a); await go(a, 'vault'); if (await shownPassword(a) !== 'saisi-hors-ligne') throw new Error('non propagé');
  await a.reload(); await unlock(a, pw);
}, b);
await step('erreurs de page', async () => { const bad = [...new Set(errors)].filter(e => !/ERR_INTERNET_DISCONNECTED|status of 40[13]/.test(e)); if (bad.length) throw new Error(bad.join('\n')); });
await browser.close(); stop(); finish();
