/** Dernier contrôle avant une mise en ligne. Ce qui manque et que vous seul pouvez remplir est dit clairement. */
import { existsSync, readFileSync } from 'node:fs';

const at = p => new URL(`../${p}`, import.meta.url), text = p => readFileSync(at(p), 'utf8'), json = p => JSON.parse(text(p));
const c = json('site.config.json'), { version } = json('package.json'), bad = [], todo = [], advice = [];
const need = (ok, list, m) => { if (!ok) list.push(m); };

for (const f of ['dist/index.html', 'dist-extension/manifest.json']) if (!existsSync(at(f))) { console.error(`${f} absent : lancez d’abord npm run package`); process.exit(1); }
const html = text('dist/index.html'), headers = text('dist/_headers'), ext = json('dist-extension/manifest.json');
need(ext.version === version && html.includes('Content-Security-Policy'), bad, 'La construction n’est pas à jour : npm run package');
need(!ext.host_permissions, bad, 'L’extension contient des accès de test : npm run package');
need(/frame-ancestors 'none'/.test(headers) && /Strict-Transport-Security/.test(headers), bad, 'En-têtes de sécurité absents');
need(!c.url || headers.includes(`script-src ${c.url.replace(/\/+$/, '')}/assets/`), bad, 'La politique de sécurité laisserait passer les scripts de l’hébergeur : npm run package');
need(text('CHANGELOG.md').includes(`## ${version}`), bad, `CHANGELOG.md ne parle pas de la version ${version}`);
for (const f of ['confidentialite.html', 'licences.txt', '404.html', 'partage.jpg', 'sw.js', 'app.webmanifest']) need(existsSync(at(`dist/${f}`)), bad, `dist/${f} absent`);

need(/^https:\/\/[^/]+/.test(c.url), todo, 'url : l’adresse https du site');
need(c.publisher.name || c.publisher.anonymous, todo, 'publisher.name : votre nom ou celui de votre société (ou "anonymous": true pour un particulier)');
need(c.publisher.contact || c.contactForm, c.publisher.anonymous ? advice : todo, 'publisher.contact : une adresse e-mail publique, qui sert aussi à signaler une faille');
need(c.host.name && c.host.address, todo, 'host.name et host.address : votre hébergeur');
need(!c.url || html.includes(c.url.replace(/\/+$/, '')), bad, 'site.config.json a changé depuis la construction : npm run package');

for (const m of bad) console.log('À corriger   ', m);
for (const m of todo) console.log('À renseigner ', m, '  (site.config.json)');
for (const m of advice) console.log('Conseillé    ', m, '  (site.config.json)');
if (!bad.length && !todo.length) console.log(`KEYGUARD ${version} : prêt à être mis en ligne.`);
process.exitCode = bad.length || todo.length ? 1 : 0;
