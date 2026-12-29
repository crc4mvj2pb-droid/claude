/** Compare le site en ligne à la version construite ici (npm run build). Sans argument : l'adresse de site.config.json. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), dist = `${root}dist`;
const url = (process.argv[2] ?? JSON.parse(readFileSync(`${root}site.config.json`, 'utf8')).url).replace(/\/+$/, '');
const sha = b => createHash('sha256').update(b).digest('hex');
// Netlify gratuit ajoute sa propre balise aux pages ; la CSP l'empêche de s'exécuter. Rien d'autre n'est toléré.
const added = /\s*<script[^>]*\ssrc="\/\.netlify\/scripts\/[^"]*"[^>]*><\/script>\s*/g;
const files = readdirSync(dist, { recursive: true }).map(String).filter(f => statSync(`${dist}/${f}`).isFile() && f !== '_headers');
const bad = []; let tags = 0;
const check = async f => {
  const r = await fetch(`${url}/${f === 'index.html' ? '' : f}`, { cache: 'no-store' }), want = readFileSync(`${dist}/${f}`);
  if (!r.ok && f !== '404.html') { bad.push(`${f} : réponse ${r.status}`); return; }
  let got = Buffer.from(await r.arrayBuffer());
  if (f.endsWith('.html')) { const t = got.toString('utf8'); tags += t.match(added)?.length ?? 0; got = Buffer.from(t.replace(added, '').trimEnd()); if (sha(got) !== sha(Buffer.from(want.toString('utf8').trimEnd()))) bad.push(`${f} : contenu différent`); }
  else if (sha(got) !== sha(want)) bad.push(`${f} : contenu différent`);
};
for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map(check));
const wanted = [...readFileSync(`${dist}/_headers`, 'utf8').split('\n/app')[0].matchAll(/^ {2}([\w-]+): (.*)$/gm)], h = (await fetch(url)).headers;
for (const [, k, v] of wanted) if (k !== 'Strict-Transport-Security' ? h.get(k) !== v : !h.get(k)) bad.push(`en-tête ${k} : ${h.get(k) ?? 'absent'}`);
for (const m of bad) console.log('DIFFÉRENT', m);
console.log(bad.length ? `${url} ne correspond pas à ce code source.` : `${url} : ${files.length} fichiers et ${wanted.length} en-têtes conformes au code source${tags ? ` (${tags} balise(s) de l'hébergeur, bloquée(s))` : ''}.`);
process.exit(bad.length ? 1 : 0);
