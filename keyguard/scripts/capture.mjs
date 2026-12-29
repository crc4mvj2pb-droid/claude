/**
 * Photographie la vraie interface (démo, comptes fictifs) pour la page d'accueil, et mesure où la caméra doit viser.
 * À relancer quand l'interface change : npm run build && npm run capture. Demande Python + Pillow pour l'encodage WebP.
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, go, root, startServer } from '../e2e/kit.mjs';

const W = 1360, H = 850, out = `${root}/src/app/showcase`, tmp = await mkdtemp(join(tmpdir(), 'kg-cap-'));
const stop = await startServer(8798, tmp, 'k');
const proxy = process.env.HTTPS_PROXY && { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost' } };
const b = await chromium.launch({ ...proxy });
const c = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2.5, ignoreHTTPSErrors: !!proxy }), p = await c.newPage();
c.setDefaultTimeout(30000);
const scenes = { w: W, h: H, spots: {} };
const spot = async (name, loc) => { const r = await loc.boundingBox(); scenes.spots[name] = [r.x, r.y, r.width, r.height].map((v, i) => +(v / (i % 2 ? H : W)).toFixed(4)); };
const quiet = async () => { for (const t of await p.locator('.toast [aria-label=Fermer]').all()) await t.click().catch(() => {}); await p.mouse.move(5, 5); await p.waitForTimeout(400); };
const snap = async name => { await quiet(); await p.screenshot({ path: `${tmp}/${name}.png` }); execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],"WEBP",quality=80,method=6)', `${tmp}/${name}.png`, `${out}/${name}.webp`]); };

await p.goto('http://localhost:8798/'); await p.getByRole('button', { name: 'Explorer la démo' }).first().click(); await p.locator('.shell').waitFor(); await p.waitForTimeout(1200);
await spot('score', p.locator('.overview')); await snap('dashboard');
await go(p, 'vault'); await p.locator('.accounts button', { hasText: 'Banque Alméria' }).first().click(); await p.locator('.detail .secret').first().getByRole('button', { name: 'Afficher' }).click(); await p.evaluate(() => document.querySelectorAll('.vault-list, .detail, main').forEach(e => e.scrollTo(0, 0))); await spot('secret', p.locator('.detail .fields').first()); await snap('vault');
// Vraie analyse : les mots de passe fictifs sont comparés à la vraie base publique.
await go(p, 'security'); await p.getByRole('button', { name: 'Analyser maintenant' }).click(); await p.getByText(/Analyse (terminée|incomplète)/).first().waitFor(); if (await p.getByText('Analyse incomplète').count()) console.log('ATTENTION : analyse incomplète');
await spot('leaks', p.locator('.expo-list > li').first()); await spot('levels', p.locator('.levels')); await snap('security');
await go(p, 'rotation'); await p.getByRole('button', { name: 'Planning' }).click(); await p.locator('.plan-row', { hasText: 'Pixelane' }).getByRole('button', { name: 'Lancer' }).click(); await p.locator('dialog').getByRole('button', { name: 'Lancer la rotation' }).click();
await p.locator('dialog .status.requires_action').waitFor(); await p.waitForTimeout(300); await spot('both', p.locator('dialog .pair')); await spot('steps', p.locator('dialog .steps')); await snap('rotation');
await writeFile(`${out}/scenes.json`, JSON.stringify(scenes)); console.log(scenes.spots);
await b.close(); stop();
