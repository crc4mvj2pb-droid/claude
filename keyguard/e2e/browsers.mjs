/** Le parcours essentiel dans un autre moteur : BROWSER=webkit|firefox|chromium node e2e/browsers.mjs */
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addAccount, createVault, devices, engine, finish, fromCapture, launcher, master, shot, shownPassword, startServer, step, unlock, visit } from './kit.mjs';

const url = 'http://localhost:8795/', stop = await startServer(8795, await mkdtemp(join(tmpdir(), 'kg-nav-')), 'cle-de-test-locale');
const b = await launcher.launch(engine === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
const phone = engine === 'firefox' ? { viewport: { width: 390, height: 664 }, hasTouch: true } : devices['iPhone 13'];
const wide = engine === 'firefox' ? { viewport: { width: 750, height: 342 }, hasTouch: true } : devices['iPhone 13 landscape'];
const errors = [];
const open = async o => { const c = await b.newContext(o); c.setDefaultTimeout(30000); const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/WebGL/i.test(m.text()) && !fromCapture(m.text())) errors.push(m.text()); }); await visit(p, url); await p.locator('canvas[data-ready], .hero.flat').first().waitFor(); return p; };
const fits = p => p.evaluate(() => {
  const out = [...document.querySelectorAll('.hero h1, .hero-say > p, .hero-say .btn, .hero-try code, .hero-try button')].map(e => [e, e.getBoundingClientRect()]).filter(([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1).map(([e]) => e.textContent.slice(0, 30));
  if (document.documentElement.scrollWidth > innerWidth) out.push(`page large de ${document.documentElement.scrollWidth}`);
  return out;
});
console.log('moteur', engine, b.version());

for (const [name, o] of [['portrait', phone], ['paysage', wide], ['ordinateur', { viewport: { width: 1360, height: 850 } }]]) {
  const p = await open(o);
  await step(`${name} : l’accueil tient dans l’écran`, async () => { await p.waitForTimeout(800); await shot(p, `${engine}-${name}-0`); const bad = await fits(p); if (bad.length) throw new Error(bad.join(' | ')); }, p);
  await step(`${name} : scène 3D ou logo, et mot de passe renouvelé`, async () => { console.log('     3D :', await p.locator('.hero.flat').count() ? 'non, logo affiché' : 'oui'); const read = () => p.locator('.hero-try .sr').textContent(); const a = await read(); await p.getByRole('button', { name: 'Renouveler' }).first().click(); if (a === await read()) throw new Error('inchangé'); }, p);
  await step(`${name} : défilement jusqu’au bout`, async () => {
    if (!await p.locator('.hero.flat').count()) { await p.evaluate(() => scrollTo(0, 0.8 * (document.querySelector('.hero').offsetHeight - innerHeight) * .75)); await p.waitForFunction(() => document.querySelector('.hero-in').style.visibility === 'visible'); await p.waitForTimeout(500); await shot(p, `${engine}-${name}-1`); }
    for (const [k, sel] of [[2, '.tour article:nth-child(2) h2'], [3, '.bench h2'], [4, '.loupe h2'], [5, '.land-end h2']]) { await p.locator(sel).evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(600); await shot(p, `${engine}-${name}-${k}`); }
  }, p);
  await step(`${name} : la démo s’ouvre et une rotation aboutit`, async () => {
    await p.locator('.land-end').getByRole('button', { name: 'Explorer la démo' }).click(); await p.locator('.shell').waitFor(); await p.waitForTimeout(1200); await shot(p, `${engine}-${name}-6`);
    await p.getByRole('button', { name: /Renouveler un mot de passe/ }).click(); await p.getByRole('button', { name: 'Lancer la rotation' }).click(); await p.waitForTimeout(900); await shot(p, `${engine}-${name}-7`);
    await p.locator('dialog .status.success').waitFor(); await shot(p, `${engine}-${name}-8`);
  }, p);
  await p.context().close();
}
await step('coffre réel : création, compte, rechargement, déverrouillage', async () => {
  const p = await open(phone), pw = master(), secret = `essai-${Date.now()}-Zz!`;
  await createVault(p, pw); await addAccount(p, { name: 'Service test', url: 'https://service.example', username: 'moi', password: secret });
  if (await shownPassword(p) !== secret) throw new Error('mot de passe différent');
  await p.waitForTimeout(500); await p.reload(); await unlock(p, pw); await p.evaluate(() => { location.hash = 'vault'; }); await p.locator('.accounts button', { hasText: 'Service test' }).first().click();
  if (await shownPassword(p) !== secret) throw new Error('mot de passe perdu au rechargement');
});
await step('aucune erreur dans la console', async () => { if (errors.length) throw new Error([...new Set(errors)].join(' | ')); });
await b.close(); stop(); finish();
