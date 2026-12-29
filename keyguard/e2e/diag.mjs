import { mkdtemp } from 'node:fs/promises'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { createVault, launcher, master, startServer } from './kit.mjs';
const stop = await startServer(8796, await mkdtemp(join(tmpdir(), 'kg-')), 'cle-de-test-locale'), url = 'http://localhost:8796/', b = await launcher.launch();
const hook = () => {
  addEventListener('securitypolicyviolation', e => console.log('VIOLATION', e.effectiveDirective, e.blockedURI, e.sourceFile, e.lineNumber, JSON.stringify(e.sample), e.target?.nodeName, e.target?.outerHTML?.slice(0, 300)), true);
  for (const k of ['appendChild', 'insertBefore', 'append']) { const f = Element.prototype[k]; Element.prototype[k] = function (...a) { for (const n of a) if (n?.nodeName === 'STYLE') console.log('STYLE', k, n.textContent.slice(0, 200), new Error().stack.slice(0, 400)); return f.apply(this, a); }; }
};
const page = async name => { const c = await b.newContext(), p = await c.newPage(); await p.addInitScript(hook); let where = 'ouverture'; p.on('console', m => { if (/VIOLATION|STYLE|Refused/.test(m.text())) console.log(`[${name}] [${where}]`, m.text()); }); return { p, at: async (w, f) => { where = w; await f(); await p.waitForTimeout(700); } }; };
const x = await page('sans capture'); await x.at('accueil', () => x.p.goto(url)); await x.at('défilement', () => x.p.locator('.land-end h2').scrollIntoViewIfNeeded());
await x.at('démo', async () => { await x.p.locator('.land-end').getByRole('button', { name: 'Explorer la démo' }).click(); await x.p.locator('.shell').waitFor(); });
await x.at('rotation', async () => { await x.p.getByRole('button', { name: /Renouveler un mot de passe/ }).click(); await x.p.getByRole('button', { name: 'Lancer la rotation' }).click(); await x.p.locator('dialog .status.success').waitFor(); });
const v = await page('coffre'); await v.at('accueil', () => v.p.goto(url)); await v.at('création', () => createVault(v.p, master()));
const y = await page('capture'); await y.at('accueil', () => y.p.goto(url)); await y.at('capture normale', () => y.p.screenshot()); await y.at('capture initial', () => y.p.screenshot({ caret: 'initial' }));
console.log('fin'); await b.close(); stop();
