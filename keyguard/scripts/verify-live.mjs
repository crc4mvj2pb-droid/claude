/** Compare le site en ligne à la version construite ici (npm run build). Sans argument : l'adresse de site.config.json. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), dist = `${root}dist`;
const url = (process.argv[2] ?? JSON.parse(readFileSync(`${root}site.config.json`, 'utf8')).url).replace(/\/+$/, '');
const sha = b => createHash('sha256').update(b).digest('hex');
// Netlify gratuit ajoute aux pages un commentaire et sa balise, que la CSP empêche de s'exécuter. Rien d'autre n'est toléré.
const added = /<script async src="\/\.netlify\/scripts\/[^"<>]*"[^<>]*>\s*<\/script>|<!-- This site is hosted on Netlify\.(?:(?!-->)[^<>])*-->/g;
// Netlify retire aussi du formulaire ses propres attributs, une fois lus, et raccourcit les liens entre pages.
const flat = t => t.replace(/<a href='\/([\w-]+)'>/g, '<a href="./$1.html">').replace(/<form [^>]*name=["']contact["'][^>]*>/, '<form>').replace(/>\s+</g, '><').trim();
const files = readdirSync(dist, { recursive: true }).map(String).filter(f => statSync(`${dist}/${f}`).isFile() && f !== '_headers');
const bad = []; let tags = 0;
const check = async f => {
  const get = () => fetch(`${url}/${f === 'index.html' ? '' : f}`, { cache: 'no-store' });
  const r = await get().catch(get), /* une connexion perdue n'est pas une différence */ want = readFileSync(`${dist}/${f}`);
  if (!r.ok && f !== '404.html') { bad.push(`${f} : réponse ${r.status}`); return; }
  const got = Buffer.from(await r.arrayBuffer());
  if (f.endsWith('.html')) { const t = got.toString('utf8'); tags += t.match(added)?.length ?? 0; if (flat(t.replace(added, '')) !== flat(want.toString('utf8'))) bad.push(`${f} : contenu différent`); }
  else if (sha(got) !== sha(want)) bad.push(`${f} : contenu différent`);
};
for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map(check));
const wanted = [...readFileSync(`${dist}/_headers`, 'utf8').split('\n/app')[0].matchAll(/^ {2}([\w-]+): (.*)$/gm)], h = (await fetch(url)).headers;
for (const [, k, v] of wanted) if (k !== 'Strict-Transport-Security' ? h.get(k) !== v : !h.get(k)) bad.push(`en-tête ${k} : ${h.get(k) ?? 'absent'}`);
for (const m of bad) console.log('DIFFÉRENT', m);
console.log(bad.length ? `${url} ne correspond pas à ce code source.` : `${url} : ${files.length} fichiers et ${wanted.length} en-têtes conformes au code source${tags ? ` (${tags} ajouts de l'hébergeur, sans effet)` : ''}.`);
process.exit(bad.length ? 1 : 0);
