/** Image de partage et captures pour la boutique d'extensions, prises dans la vraie démo. Prérequis : npm run build */
import { mkdtemp, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, root, startServer } from '../e2e/kit.mjs';

const stop = await startServer(8799, await mkdtemp(join(tmpdir(), 'kg-img-')), 'cle-de-test-locale'), b = await chromium.launch(), out = `${root}/docs/boutique`;
await mkdir(out, { recursive: true });
const b64 = async f => (await readFile(`${root}/${f}`)).toString('base64');
const font = await b64('node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2'), lock = await b64('src/app/showcase/lock.webp');
const poster = async (width, height, path, say) => {
  const p = await b.newPage({ viewport: { width, height } });
  await p.setContent(`<style>@font-face{font-family:G;src:url(data:font/woff2;base64,${font});font-weight:100 900}body{margin:0;height:100vh;background:#1c4ded;color:#fff;font-family:G;overflow:hidden;position:relative}p{position:absolute;margin:0}.w{inset:${say ? '21%' : '30%'} 0 auto;text-align:center;font-weight:800;font-size:18vw;line-height:1;letter-spacing:-.055em}img{position:absolute;left:0;right:0;margin:auto;top:${say ? '1%' : '4%'};height:${say ? '76%' : '92%'}}.s{left:0;right:0;bottom:7%;text-align:center;font-weight:600;font-size:3.6vw;letter-spacing:-.03em}</style><p class="w">KEYGUARD</p><img src="data:image/webp;base64,${lock}">${say ? '<p class="s">Vos mots de passe se renouvellent. Vos accès restent.</p>' : ''}`);
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200); await p.screenshot({ path, ...(path.endsWith('jpg') && { type: 'jpeg', quality: 86 }) }); await p.close();
};
await poster(1200, 630, `${root}/src/platform/web/icons/partage.jpg`, true);
await poster(440, 280, `${out}/vignette-440x280.png`, false);

const p = await b.newPage({ viewport: { width: 1280, height: 800 } }), shot = n => p.screenshot({ path: `${out}/${n}-1280x800.png` }), go = h => p.evaluate(x => { location.hash = x; }, h);
await p.goto('http://localhost:8799/'); await p.getByRole('button', { name: 'Explorer la démo' }).first().click(); await p.locator('.shell').waitFor();
await p.getByRole('button', { name: /Renouveler un mot de passe/ }).click(); await p.getByRole('button', { name: 'Lancer la rotation' }).click(); await p.locator('dialog .status.success').waitFor(); await p.waitForTimeout(600); await shot('2-rotation');
await p.keyboard.press('Escape'); await go('dashboard'); await p.getByRole('button', { name: 'Masquer ces propositions' }).click(); await p.waitForTimeout(6000); await shot('1-dashboard');
await go('vault'); await p.locator('.accounts button', { hasText: 'Banque Alméria' }).first().click(); await p.waitForTimeout(500); await shot('3-coffre');
await go('generator'); await p.waitForTimeout(500); await shot('4-generateur');
await b.close(); stop();
