import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launcher, startServer } from './kit.mjs';
const url = 'http://localhost:8796/', stop = await startServer(8796, await mkdtemp(join(tmpdir(), 'kg-')), 'cle-de-test-locale');
for (const sw of ['allow', 'block']) for (let n = 0, end = Date.now() + 80_000; n < 25 && Date.now() < end; n++) {
  const b = await launcher.launch(), t0 = Date.now();
  await Promise.all([1280, 1280, 360].map(async (width, i) => {
    const p = await b.newPage({ viewport: { width, height: 780 }, serviceWorkers: sw }), log = [], live = new Set();
    const at = x => log.push(`${Date.now() - t0} ${x}`);
    p.on('request', r => { live.add(r.url()); }); p.on('requestfinished', r => live.delete(r.url())); p.on('requestfailed', r => { live.delete(r.url()); at('échec ' + r.url() + r.failure()?.errorText); });
    p.on('domcontentloaded', () => at('dom')); p.on('load', () => at('load')); p.on('framenavigated', () => at('nav')); p.on('console', m => at(m.type() + ' ' + m.text().slice(0, 90)));
    const t = Date.now();
    await p.goto(url, { timeout: 10000 }).catch(async () => {
      const state = await Promise.race([p.evaluate(() => [document.readyState, location.href, !!navigator.serviceWorker?.controller, performance.getEntriesByType('resource').length].join()), new Promise(ok => setTimeout(() => ok('page muette'), 2000))]).catch(e => e.message);
      console.log('BLOCAGE', sw, n, i, '| état', state, '| en attente', [...live].join(' '), '|', log.join(' ; '));
    });
    if (Date.now() - t > 4000) console.log('lent', sw, n, i, Date.now() - t);
  }));
  await b.close(); if (n % 5 === 0) console.log(sw, n, Date.now() - t0);
}
stop(); process.exit(0);
