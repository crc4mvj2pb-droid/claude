/** Page d'accueil : scène 3D, entrée par la serrure, banc d'essai, loupe, et solutions de repli. */
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, startServer } from './kit.mjs';

const url = 'http://localhost:8794/', stop = await startServer(8794, await mkdtemp(join(tmpdir(), 'kg-land-')), 'k');
let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log('ok   ', name); } catch (e) { failed++; console.log('ÉCHEC', name, String(e).slice(0, 300)); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m} : ${a} au lieu de ${b}`); };
const gl = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const open = async (b, o = {}) => { const p = await b.newPage({ viewport: { width: 1280, height: 800 }, ...o }); p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/WebGL/.test(m.text())) errors.push(m.text()); }); await p.goto(url); return p; };
const scroll = async (p, v) => { await p.evaluate(y => scrollTo(0, y * innerHeight), v); await p.waitForTimeout(700); };

await Promise.all([
  (async () => {
    const p = await open(gl);
    await step('la scène 3D s’affiche', () => p.locator('canvas[data-ready]').waitFor());
    await step('renouveler change le mot de passe et la couleur', async () => {
      const read = () => p.evaluate(() => [document.querySelector('.hero-try .sr').textContent, document.querySelector('.hero').style.getPropertyValue('--world')]);
      const a = await read(); await p.getByRole('button', { name: 'Renouveler' }).first().click(); const b = await read();
      if (a[0] === b[0] || a[1] === b[1] || b[0].length !== 14) throw new Error('rien n’a changé');
    });
    await step('le défilement ouvre la serrure puis l’écran entier', async () => {
      const clip = () => p.evaluate(() => { const e = document.querySelector('.hero-in'); return [e.style.visibility, e.style.clipPath.slice(0, 4)].join(); });
      await scroll(p, 0.8); eq(await clip(), 'visible,path', 'pendant'); await scroll(p, 1.68); eq(await clip(), 'visible,none', 'après'); await scroll(p, 0); eq((await clip()).split(',')[0], 'hidden', 'retour');
    });
    await p.close();
  })(),
  (async () => {
    const p = await open(gl); const bench = p.locator('.bench');
    for (const [kind, text] of [['Accepte', 'a ouvert le compte'], ['Coupe la connexion', 'Les deux mots de passe sont gardés'], ['Ment', 'L’ancien mot de passe ouvre toujours'], ['Refuse', 'L’ancien mot de passe ouvre toujours']])
      await step(`banc d’essai : ${kind}`, async () => { await bench.getByRole('button', { name: kind }).click(); await bench.getByRole('button', { name: 'Renouveler' }).click(); await bench.getByRole('status').filter({ hasText: text }).waitFor(); });
    await step('la loupe suit le pointeur', async () => {
      const v = p.locator('.loupe-view'); await v.scrollIntoViewIfNeeded(); const r = await v.boundingBox(); await p.mouse.move(r.x + r.width * 0.75, r.y + r.height * 0.5); await p.waitForTimeout(100);
      eq(await p.locator('.lens').evaluate(e => (+e.style.getPropertyValue('--x')).toFixed(1)), '0.8', 'position');
    });
    await step('l’accueil mène à la démo', async () => { await p.locator('.land-end').getByRole('button', { name: 'Explorer la démo' }).click(); await p.getByText('Security Overview').waitFor(); await p.waitForFunction(() => document.querySelector('.dial strong')?.textContent === '72'); });
    await p.close();
  })(),
  (async () => {
    for (const width of [360, 768]) await step(`aucun débordement à ${width} px`, async () => { const p = await open(gl, { viewport: { width, height: 780 } }); eq(await p.evaluate(() => document.documentElement.scrollWidth), width, 'largeur'); await p.close(); });
    await step('mouvement réduit : pas de plongée, tout reste lisible', async () => { const p = await open(gl, { reducedMotion: 'reduce' }); await p.locator('canvas[data-ready]').waitFor(); await scroll(p, 0.8); eq(await p.locator('.hero-in').evaluate(e => getComputedStyle(e).visibility), 'hidden', 'serrure'); await p.close(); });
    const plain = await chromium.launch({ args: ['--disable-gpu', '--disable-3d-apis'] });
    await step('sans WebGL : le logo remplace la scène', async () => { const p = await open(plain); await p.locator('.hero.flat .hero-logo').waitFor(); await p.getByRole('button', { name: 'Explorer la démo' }).first().click(); await p.locator('.shell').waitFor(); await p.close(); });
    await plain.close();
  })(),
]);
await step('aucune erreur dans la console', async () => { if (errors.length) throw new Error(errors.join(' | ')); });
await gl.close(); stop(); process.exit(failed ? 1 : 0);
