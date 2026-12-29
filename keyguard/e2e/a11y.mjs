/** Accessibilité : règles WCAG 2.2 A et AA vérifiables par axe-core, sur chaque écran, en sombre et en clair. Ne remplace pas un essai humain. */
import { readFile } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, finish, go, startServer, step } from './kit.mjs';

const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const stop = await startServer(8789, await mkdtemp(join(tmpdir(), 'kg-e2e-')), 'cle-de-test-locale');
const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }), p = await c.newPage(); c.setDefaultTimeout(12000);
await c.route(/pwnedpasswords\.com|haveibeenpwned\.com/, r => r.abort());
const check = name => step(name, async () => {
  await p.waitForTimeout(250); await p.evaluate(axe);
  const v = await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })).violations.map(x => `${x.id} (${x.impact}) ×${x.nodes.length} : ${x.nodes.slice(0, 3).map(n => `${n.target.join(' ')} ${n.any[0]?.message ?? n.failureSummary?.split('\n')[1] ?? ''}`).join(' | ')}`));
  if (v.length) throw new Error(v.join('\n'));
  const doubt = await p.evaluate(async () => (await axe.run(document, { runOnly: ['color-contrast'] })).incomplete.flatMap(x => x.nodes.map(n => n.target.join(' ') + ' : ' + n.any[0]?.message)));
  if (doubt.length && process.env.A11Y_DOUBTS) console.log('     à voir', doubt.length, doubt.slice(0, 3).join(' | '));
}, p);
await p.goto('http://localhost:8789/'); await check('accueil');
for (const f of ['confidentialite.html', 'contact.html', '404.html']) { await p.goto(`http://localhost:8789/${f}`); await check(f); }
await p.goto('http://localhost:8789/');
await step('témoin : l’outil voit bien un défaut volontaire', async () => {
  await p.evaluate(axe); const n = await p.evaluate(async () => { const e = document.createElement('button'); e.style.cssText = 'color:#222;background:#111'; e.textContent = 'Texte illisible'; document.body.append(e); const i = document.createElement('input'); document.body.append(i); const r = await axe.run(document); e.remove(); i.remove(); return r.violations.map(v => v.id); });
  if (!n.includes('color-contrast') || !n.includes('label')) throw new Error(n.join());
}, p);
await p.getByRole('button', { name: 'Explorer la démo' }).first().click(); await p.locator('.shell').waitFor();
for (const theme of ['Sombre', 'Clair']) {
  await go(p, 'preferences'); await p.getByRole('button', { name: theme }).click();
  for (const h of ['dashboard', 'vault', 'rotation', 'generator', 'security', 'preferences']) { await go(p, h); await check(`${theme} : ${h}`); }
  await go(p, 'vault'); await p.locator('.accounts button', { hasText: 'Banque Alméria' }).first().click(); await check(`${theme} : fiche`);
  await p.getByRole('button', { name: 'Ajouter', exact: true }).click(); await check(`${theme} : formulaire`); await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'Renouveler maintenant' }).click(); await check(`${theme} : rotation d’un compte`); await p.keyboard.press('Escape');
}
await step('au clavier seul : le dialogue prend puis rend le focus', async () => {
  const add = p.getByRole('button', { name: 'Ajouter', exact: true }); await add.focus(); await p.keyboard.press('Enter'); await p.locator('dialog').waitFor();
  if (!await p.evaluate(() => !!document.activeElement?.closest('dialog'))) throw new Error('focus hors du dialogue');
  await p.keyboard.press('Escape'); await p.locator('dialog').waitFor({ state: 'detached' });
  if (!await add.evaluate(e => e === document.activeElement)) throw new Error('focus perdu à la fermeture');
}, p);
await b.close(); stop(); finish();
