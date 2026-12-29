/** Application web complète : démo, coffre personnel, sécurité, sauvegarde. Prérequis : npm run build */
import crypto from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, finish, go, master, shot, startServer, step } from './kit.mjs';

const PORT = 8792, url = `http://localhost:${PORT}/`; // WebAuthn refuse les adresses IP;
const stop = await startServer(PORT, await mkdtemp(join(tmpdir(), 'kg-e2e-')), 'cle-de-test-locale');
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1360, height: 860 }, permissions: ['clipboard-read', 'clipboard-write'] });
// Réponse déterministe : ces tests ne dépendent pas du réseau.
await ctx.route(/pwnedpasswords\.com|haveibeenpwned\.com/, r => r.abort());
const p = await ctx.newPage(); const errors = [];
p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
/** La page ne peut pas lire le presse-papiers (Permissions-Policy) : on colle ailleurs, comme le ferait l'utilisateur. */
const pasted = async () => { const q = await ctx.newPage(); await q.route('**/coller', r => r.fulfill({ contentType: 'text/html', body: '<textarea autofocus></textarea>' })); await q.goto(`${url}coller`); await q.locator('textarea').focus(); await q.keyboard.press('ControlOrMeta+V'); await q.waitForTimeout(200); const v = await q.locator('textarea').inputValue(); await q.close(); return v; };
const btn = n => p.getByRole('button', { name: n });

await p.goto(url); await btn('Explorer la démo').first().waitFor(); await shot(p, 'welcome');
await step('démo', async () => { await btn('Explorer la démo').first().click(); await p.getByText('Security Overview').waitFor(); await p.waitForTimeout(1100); await shot(p, 'dash'); });
const rotate = async name => {
  await go(p, 'rotation'); await btn('Planning').click();
  await p.locator('.plan-row', { hasText: name }).getByRole('button', { name: 'Lancer' }).click();
  await p.locator('dialog').getByRole('button', { name: 'Lancer la rotation' }).click();
};
await step('rotation réussie', async () => { await rotate('Tandem RH'); await p.waitForTimeout(700); await shot(p, 'running'); await p.locator('dialog .status.success').waitFor({ timeout: 15000 }); await shot(p, 'success'); await p.keyboard.press('Escape'); });
await step('incertaine puis vérifiée', async () => {
  await rotate('Pixelane'); await p.locator('dialog .status.requires_action').waitFor({ timeout: 25000 }); await p.waitForTimeout(200); await shot(p, 'uncertain');
  await p.waitForTimeout(8000); await p.locator('dialog').getByRole('button', { name: 'Vérifier maintenant' }).click(); await p.locator('dialog .status.success').waitFor({ timeout: 15000 }); await p.keyboard.press('Escape'); });
await step('échec silencieux', async () => { await rotate('Cinéroute'); await p.locator('dialog .status.failed').waitFor({ timeout: 25000 }); await p.getByText('mais le nouveau mot de passe ne fonctionne pas').first().waitFor(); await p.keyboard.press('Escape'); });
await step('guidée', async () => { await go(p, 'rotation'); await p.locator('.plan-row', { hasText: 'Épargne Lys' }).getByRole('button', { name: 'Lancer' }).click(); await btn('Préparer le mot de passe').click(); await btn('Le nouveau fonctionne').click(); await btn('Oui, je me suis connecté avec').click(); await p.locator('dialog .status.success').waitFor(); await p.keyboard.press('Escape'); });
await step('planning', async () => { await p.waitForTimeout(300); await shot(p, 'plan'); await btn('Suivi').click(); await p.waitForTimeout(200); await shot(p, 'log'); await btn('Récupération').click(); await p.waitForTimeout(200); await shot(p, 'recovery'); });
await step('coffre', async () => { await go(p, 'vault'); await p.locator('.accounts button', { hasText: 'Banque Alméria' }).first().click(); await p.waitForTimeout(400); await shot(p, 'vault'); await p.locator('.accounts button', { hasText: 'Cinéroute' }).first().click(); await p.waitForTimeout(300); await shot(p, 'vault-failed'); });
await step('générateur', async () => { await go(p, 'generator'); await p.waitForTimeout(300); await shot(p, 'gen'); });
await step('sécurité', async () => { await go(p, 'security'); await btn('Analyser maintenant').click(); await p.getByText('Analyse incomplète').waitFor({ timeout: 15000 }); if (await p.locator('.levels button', { hasText: 'Safe' }).locator('strong').textContent() !== '0') throw new Error('« Safe » sans réponse de la source'); await shot(p, 'sec'); await p.locator('main').evaluate(m => m.scrollTo(0, 1200)); await shot(p, 'sec2'); });
await step('réglages clair', async () => { await go(p, 'preferences'); await btn('Clair').click(); await p.waitForTimeout(300); await shot(p, 'settings'); await go(p, 'dashboard'); await p.waitForTimeout(1000); await shot(p, 'dash-light'); await btn(/^Notifications/).click(); await p.waitForTimeout(200); await shot(p, 'bell'); await p.keyboard.press('Escape'); });
for (const w of [390, 720]) await step('largeur ' + w, async () => {
  await p.setViewportSize({ width: w, height: 844 });
  for (const h of ['dashboard', 'vault', 'rotation', 'generator', 'security', 'preferences']) {
    await go(p, h); await p.waitForTimeout(350);
    const o = await p.evaluate(() => { const m = document.querySelector('main'); const W = innerWidth; return { over: m.scrollWidth - m.clientWidth, bad: [...m.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > W + 1 && !e.closest('.chips, .tryout ol')).slice(0, 3).map(e => e.className || e.tagName) }; });
    if (o.over > 0 || o.bad.length) throw new Error(`débordement ${w} ${h} ${JSON.stringify(o)}`); await shot(p, `m${w}-${h}`);
  } });
await p.setViewportSize({ width: 1360, height: 860 });
// vrai coffre
const cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true } });
const M = master();
let code;
await step('recherche rapide au clavier', async () => {
  await go(p, 'dashboard'); await p.keyboard.press('Control+k'); const box = p.getByRole('combobox', { name: 'Rechercher un compte' }); await box.waitFor(); await box.fill('ba');
  const first = await p.locator('.palette [aria-selected=true] b').textContent(); if (first !== 'Banque Alméria') throw new Error(`premier résultat : ${first}`);
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp'); await shot(p, 'palette'); await p.keyboard.press('Enter'); await p.locator('.detail h2', { hasText: 'Banque Alméria' }).waitFor();
  await p.keyboard.press('Control+k'); await box.fill('zzzz'); await p.getByText('Rien ne correspond').waitFor(); await p.keyboard.press('Escape'); if (await p.locator('.palette').count()) throw new Error('toujours ouverte');
  await go(p, 'dashboard'); await p.locator('.tryout .done', { hasText: 'Retrouver un compte' }).waitFor();
});
await step('parcours de la démo : le score monte vraiment', async () => {
  const score = async () => +(await p.locator('.dial').getAttribute('aria-label')).match(/\d+/)[0]; const before = await score();
  await p.getByRole('button', { name: /Faire monter le score/ }).click(); await p.getByRole('button', { name: 'Lancer la rotation' }).click(); await p.locator('dialog .status.success').waitFor(); await p.locator('.swap-key.ok', { hasText: 'Nouveau' }).waitFor(); await shot(p, 'swap'); await p.keyboard.press('Escape');
  await go(p, 'dashboard'); await p.locator('.tryout .done', { hasText: 'Faire monter le score' }).waitFor(); const after = await score(); if (after <= before) throw new Error(`${before} → ${after}`); await p.waitForTimeout(1000); await shot(p, 'tryout');
});
await step('filtres du coffre entiers sur un écran peu haut', async () => { await go(p, 'vault'); const old = p.viewportSize(); await p.setViewportSize({ width: 1280, height: 700 }); const h = await p.locator('.chips').first().evaluate(e => e.clientHeight); await p.setViewportSize(old); if (h < 40) throw new Error(`hauteur ${h}`); });
await step('création', async () => { await btn('Quitter').click(); await btn('Créer mon coffre').first().click(); await p.getByLabel('Mot de passe maître', { exact: true }).fill(M); await p.getByLabel('Saisissez-le à nouveau').fill(M); await shot(p, 'create'); await btn('Créer le coffre').click(); await p.locator('.recovery').waitFor(); code = (await p.locator('.recovery span').allTextContents()).join('-'); await shot(p, 'kit'); await p.locator('input.mono').fill(code.slice(-4)); await btn('Ouvrir mon coffre').click(); await p.getByText('Votre coffre est prêt').waitFor(); });
await step('ajout', async () => { await go(p, 'vault'); await btn('Ajouter').first().click(); await p.getByLabel('Nom du service').fill('Exemple'); await p.getByLabel('Site web').fill('javascript:alert(1)'); await p.getByText('Adresse non valide').waitFor(); await p.getByLabel('Site web').fill('exemple.fr'); await btn('Générer').click(); await shot(p, 'add'); await btn('Ajouter au coffre').click(); await p.locator('.detail h2', { hasText: 'Exemple' }).waitFor(); });
await step('import CSV', async () => {
  await go(p, 'vault'); await btn('Importer').click();
  await p.locator('dialog input[type=file]').setInputFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('name,url,username,password\nSpotify,https://spotify.com,moi,secret-importe\nVide,https://b.fr,moi,\n') });
  await p.getByText('1 compte à importer').waitFor(); await btn('Importer 1 compte').click();
  await p.locator('.accounts b', { hasText: 'Spotify' }).waitFor();
});
await step('biométrie', async () => { await go(p, 'preferences'); await p.locator('.set-row', { hasText: 'Biométrie' }).getByRole('button').click(); await p.getByLabel('Mot de passe maître actuel').fill(M); await btn('Continuer').click(); await p.getByText('Biométrie activée').waitFor({ timeout: 8000 }); });
await step('rechargement + mauvais mdp + bon', async () => { await p.reload(); await p.getByText('Bon retour').waitFor(); await p.getByLabel('Mot de passe maître', { exact: true }).fill('non'); await btn('Déverrouiller').click(); await p.getByText('Identifiants incorrects').waitFor(); await shot(p, 'unlock'); await btn('Utiliser la biométrie').click(); await p.locator('.shell').waitFor(); });
await step('second onglet refusé', async () => { const q = await ctx.newPage(); await q.goto(url); await q.getByLabel('Mot de passe maître', { exact: true }).fill(M); await q.getByRole('button', { name: 'Déverrouiller' }).click(); await q.getByText('déjà ouvert dans un autre onglet').waitFor(); await q.close(); });
await step('2FA', async () => {
  await go(p, 'preferences'); await btn('Configurer').click(); const sec = await p.locator('dialog input[readonly]').inputValue();
  const otp = () => { const c = crypto; const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; const bits = [...sec].map(x => A.indexOf(x).toString(2).padStart(5, '0')).join(''); const k = Buffer.from(bits.match(/.{8}/g).map(x => parseInt(x, 2))); const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = c.createHmac('sha1', k).update(m).digest(); return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0'); };
  await shot(p, 'totp'); await p.getByLabel('Code à 6 chiffres').fill(otp()); await p.locator('dialog').getByRole('button', { name: 'Activer' }).click(); await p.getByText('2FA activée').waitFor();
  await p.locator('.side-foot').getByRole('button', { name: 'Verrouiller' }).click(); await p.getByLabel('Mot de passe maître', { exact: true }).fill(M); await btn('Déverrouiller').click(); await p.getByText('Deuxième vérification').waitFor(); await p.getByLabel('Code à 6 chiffres').fill('000000'); await btn('Vérifier').click(); await p.getByText('Code incorrect').waitFor(); await p.getByLabel('Code à 6 chiffres').fill(otp()); await btn('Vérifier').click(); await p.locator('.shell').waitFor(); });
await step('renouveler le code + changer le maître', async () => { await go(p, 'preferences'); await btn('Renouveler').click(); await p.getByLabel('Mot de passe maître actuel').fill(M); await btn('Créer un nouveau code').click(); await p.locator('.recovery').waitFor(); code = (await p.locator('.recovery span').allTextContents()).join('-'); await btn('Je l’ai noté').click();
  await btn('Changer').click(); await p.getByLabel('Nouveau mot de passe maître').fill(M + 'Z9'); await p.getByLabel('Saisissez-le à nouveau').fill(M + 'Z9'); await p.getByLabel('Mot de passe maître actuel').fill(M); await p.locator('dialog').getByRole('button', { name: 'Changer', exact: true }).click(); await p.getByText('Mot de passe maître changé').waitFor(); });
let backup;
await step('export', async () => { await btn('Exporter').click(); await btn('Copier le texte').click(); backup = await pasted(); if (!backup.includes('keyguard-backup') || /exemple/i.test(backup)) throw new Error('backup'); await p.locator('dialog').getByRole('button', { name: 'Fermer' }).click(); });
await step('code de récupération', async () => { await p.locator('.side-foot').getByRole('button', { name: 'Verrouiller' }).click(); await btn('Mot de passe oublié ?').click(); await p.getByLabel('Code de récupération').fill(code); await btn('Déverrouiller').click(); await p.locator('.shell').waitFor(); await go(p, 'vault'); await p.locator('.accounts b', { hasText: 'Exemple' }).waitFor(); });
await step('historique + effacer + restaurer', async () => { await go(p, 'security'); await btn('Historique').click(); await p.getByText('Déverrouillage refusé').first().waitFor(); await shot(p, 'logins'); await go(p, 'preferences'); await btn('Effacer').click(); await p.getByLabel(/Écrivez/).fill('EFFACER'); await btn('Tout effacer').click(); await btn('Créer mon coffre').first().waitFor(); await p.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(backup) }); await p.getByText('Bon retour').waitFor(); });
await step('erreurs de page', async () => { const bad = errors.filter(e => !/ERR_FAILED/.test(e)); if (bad.length) throw new Error([...new Set(bad)].join('\n')); });
await b.close(); stop(); finish();
