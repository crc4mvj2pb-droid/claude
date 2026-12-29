/** Page d'accueil : scène 3D, entrée par la serrure, banc d'essai, loupe, et solutions de repli. */
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, engine, launcher, startServer, visit } from './kit.mjs';

const url = 'http://localhost:8794/', stop = await startServer(8794, await mkdtemp(join(tmpdir(), 'kg-land-')), 'cle-de-test-locale');
let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log('ok   ', name); } catch (e) { failed++; console.log('ÉCHEC', name, String(e).slice(0, 300)); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m} : ${a} au lieu de ${b}`); };
// BROWSER=webkit|firefox. Firefox sans écran n'a pas de WebGL : on y vérifie alors la version sans 3D.
const gl = await launcher.launch(engine === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
const ready = p => p.locator(engine === 'firefox' ? 'canvas[data-ready], .hero.flat' : 'canvas[data-ready]').first().waitFor();
const errors = [];
const open = async (b, o = {}) => { const p = await b.newPage({ viewport: { width: 1280, height: 800 }, ...o }); p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/WebGL/.test(m.text())) errors.push(m.text()); }); await visit(p, url); return p; };
const scroll = async (p, v) => { await p.evaluate(y => scrollTo(0, y * innerHeight), v); await p.waitForTimeout(700); };

await Promise.all([
  (async () => {
    const p = await open(gl);
    await step('la scène 3D s’affiche', () => ready(p));
    await step('renouveler change le mot de passe et la couleur', async () => {
      const read = () => p.evaluate(() => [document.querySelector('.hero-try .sr').textContent, document.querySelector('.hero').style.getPropertyValue('--world')]);
      const a = await read(); await p.getByRole('button', { name: 'Renouveler' }).first().click(); const b = await read();
      if (a[0] === b[0] || a[1] === b[1] || b[0].length !== 14) throw new Error('rien n’a changé');
    });
    if (!await p.locator('.hero.flat').count()) await step('le défilement ouvre la serrure puis l’écran entier', async () => {
      // On attend l'état voulu, sans durée fixe : sans carte graphique, une seule image peut prendre plus d'une seconde.
      const reach = (y, want) => p.evaluate(v => scrollTo(0, v * innerHeight), y).then(() => p.waitForFunction(w => { const e = document.querySelector('.hero-in'); return `${e.style.visibility},${e.style.clipPath.slice(0, 4)}`.startsWith(w); }, want));
      await reach(0.8, 'visible,path'); await reach(1.68, 'visible,none'); await reach(0, 'hidden');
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
    for (const [width, height] of [[320, 568], [390, 664], [430, 932], [667, 320], [844, 390], [768, 1024], [1024, 700], [1920, 1080]]) await step(`tout le texte tient à ${width} × ${height}`, async () => {
      const p = await open(gl, { viewport: { width, height } }); await ready(p);
      const bad = await p.evaluate(() => {
        const out = [], boxes = [...document.querySelectorAll('.hero h1, .hero-say > p, .hero-say .btn, .hero-try code, .hero-try button')].map(e => [e, e.getBoundingClientRect()]);
        for (const [e, r] of boxes) {
          if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`hors écran : ${e.textContent.slice(0, 20)}`);
          if (e.tagName !== 'CODE' && e.scrollWidth > e.clientWidth + 1) out.push(`coupé : ${e.textContent}`);
          for (const [f, q] of boxes) if (e !== f && r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) out.push(`superposés : ${e.className} ${f.className}`);
        }
        const free = document.querySelector('.hero-free').getBoundingClientRect(), say = document.querySelector('.hero-say h1').getBoundingClientRect();
        if (free.height < 120 || (free.bottom > say.top + 1 && free.left < say.right - 1)) out.push('le cadenas n’a pas sa place');
        const stage = document.querySelector('.tour-stage'), stacked = getComputedStyle(document.querySelector('.tour')).display === 'block';
        const room = stacked ? innerHeight - 60 - stage.offsetHeight : innerHeight - 60;
        for (const a of document.querySelectorAll('.tour article')) { const h = a.lastElementChild.getBoundingClientRect().bottom - a.firstElementChild.getBoundingClientRect().top; if (h > room) out.push(`visite : ${Math.round(h)} px pour ${Math.round(room)}`); }
        return out;
      });
      await p.close(); if (bad.length) throw new Error(bad.join(' | '));
    });
    await step('mouvement réduit : pas de plongée, tout reste lisible', async () => { const p = await open(gl, { reducedMotion: 'reduce' }); await ready(p); await scroll(p, 0.8); eq(await p.locator('.hero-in').evaluate(e => getComputedStyle(e).visibility), 'hidden', 'serrure'); await p.close(); });
    if (engine !== 'chromium') return;
    const plain = await chromium.launch({ args: ['--disable-gpu', '--disable-3d-apis'] });
    await step('sans WebGL : une image fixe remplace la scène, sans toucher au texte', async () => { const p = await open(plain); await p.locator('.hero-still').waitFor();
      for (const [width, height] of [[390, 664], [844, 390], [1280, 800]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(150); const hit = await p.evaluate(() => { const a = document.querySelector('.hero-still').getBoundingClientRect(); return [...document.querySelectorAll('.hero h1, .hero-say > p, .hero-say .btn, .hero-try code, .hero-try button')].filter(e => { const r = e.getBoundingClientRect(); return r.left < a.right - 1 && a.left < r.right - 1 && r.top < a.bottom - 1 && a.top < r.bottom - 1; }).length; }); eq(hit, 0, `textes recouverts à ${width}`); } await p.getByRole('button', { name: 'Explorer la démo' }).first().click(); await p.locator('.shell').waitFor(); await p.close(); });
    await plain.close();
  })(),
]);
await step('aucune erreur dans la console', async () => { if (errors.length) throw new Error(errors.join(' | ')); });
await gl.close(); stop(); process.exit(failed ? 1 : 0);
