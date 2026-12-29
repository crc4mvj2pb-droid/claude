/** Fichiers qui entourent l'application en ligne. Rien n'est inventé : sans éditeur ni hébergeur renseignés, pas de mentions légales. */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

export interface SiteConfig {
  url: string;
  publisher: { name: string; contact: string; address: string; anonymous: boolean };
  host: { name: string; address: string; phone: string };
  /** Page de contact reçue par Netlify Forms : à n'activer que sur Netlify, avec la détection des formulaires. */
  contactForm?: boolean;
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** Un particulier peut rester anonyme pour le public s'il nomme son hébergeur (loi française du 21 juin 2004). */
export const hasLegal = (c: SiteConfig) => !!((c.publisher.anonymous || (c.publisher.name && c.publisher.contact)) && c.host.name && c.host.address);
const base = (c: SiteConfig) => c.url.replace(/\/+$/, '');

export function headTags(c: SiteConfig) {
  const og = { 'og:type': 'website', 'og:locale': 'fr_FR', 'og:site_name': 'KEYGUARD', 'og:title': 'KEYGUARD, vos mots de passe se renouvellent, vos accès restent', 'og:description': 'Coffre chiffré sur votre appareil. L’ancien mot de passe n’est jamais retiré avant que le nouveau ait fait ses preuves.',
    // Les réseaux sociaux exigent une adresse complète.
    ...(c.url && { 'og:url': `${base(c)}/`, 'og:image': `${base(c)}/partage.jpg`, 'og:image:width': '1200', 'og:image:height': '630', 'og:image:alt': 'Un cadenas bleu devant le mot KEYGUARD' }) };
  return [...Object.entries(og).map(([property, content]) => ({ tag: 'meta', attrs: { property, content }, injectTo: 'head' as const })),
    { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' }, injectTo: 'head' as const },
    ...(c.url ? [{ tag: 'link', attrs: { rel: 'canonical', href: `${base(c)}/` }, injectTo: 'head' as const }] : [])];
}

const page = (title: string, body: string, index = true) => `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>${title}, KEYGUARD</title>${index ? '' : '<meta name="robots" content="noindex">'}
<style>:root{color-scheme:light dark}body{margin:0;font:17px/1.6 system-ui,sans-serif;background:light-dark(#fff,#08090b);color:light-dark(#0b0c0f,#f3f4f6)}header{background:#1c4ded;color:#fff;padding:18px max(20px,calc(50vw - 340px))}header a{color:#fff;font-weight:700;text-decoration:none;display:inline-block;padding:8px 0}main{max-width:680px;margin:0 auto;padding:40px 20px 96px}h1{font-size:clamp(30px,6vw,44px);line-height:1.1;letter-spacing:-.03em;margin:0 0 20px}h2{font-size:21px;margin:40px 0 8px}a{color:light-dark(#1846d6,#8fabff)}li{margin:6px 0}form label{display:block;font-weight:600;margin:20px 0 6px}input,select,textarea{box-sizing:border-box;width:100%;padding:12px;font:inherit;color:inherit;background:light-dark(#fff,#14161b);border:1px solid light-dark(#7a808c,#7a808c);border-radius:10px}form button{margin-top:24px;padding:13px 24px;font:inherit;font-weight:700;color:#fff;background:#1c4ded;border:0;border-radius:10px;cursor:pointer}form button:disabled{opacity:.6}:focus-visible{outline:3px solid #6d8dff;outline-offset:3px}</style></head>
<body><header><a href="/">KEYGUARD</a></header><main><h1>${title}</h1>
${body}
</main></body></html>
`;
/** Les pages sont à la racine ; un lien relatif marche aussi dans un sous-dossier. */
const relative = (html: string) => html.replace('href="/"', 'href="./"');

export const hasForm = (c: SiteConfig) => !!(c.contactForm && c.url);
const reachable = (c: SiteConfig) => !!c.publisher.contact || hasForm(c);
const contact = (c: SiteConfig) => [mail(c), hasForm(c) && '<a href="./contact.html">formulaire de contact</a>'].filter(Boolean).join(' ou ');
const mail = (c: SiteConfig) => (c.publisher.contact ? `<a href="${/^https?:/.test(c.publisher.contact) ? '' : 'mailto:'}${esc(c.publisher.contact)}">${esc(c.publisher.contact)}</a>` : '');

const privacy = (c: SiteConfig) => page('Confidentialité', `<p>KEYGUARD est conçu pour ne rien savoir de vous. Cette page décrit ce qui reste sur votre appareil, et ce qui en sort.</p>
<h2>Ce qui reste sur votre appareil</h2>
<ul><li>Votre coffre : comptes, mots de passe, historique et réglages. Il est chiffré avant d’être enregistré dans votre navigateur.</li><li>Votre mot de passe maître et votre code de récupération ne sont ni enregistrés ni envoyés. Personne ne peut les retrouver à votre place.</li><li>Quelques préférences non sensibles, comme le thème, en clair.</li></ul>
<p>Il n’y a ni compte à créer, ni cookie, ni mesure d’audience, ni publicité.</p>
<h2>Ce qui sort, et quand</h2>
<ul><li><b>Ouvrir le site.</b> L’hébergeur${c.host.name ? ` (${esc(c.host.name)})` : ''} reçoit, comme pour tout site, votre adresse IP, l’heure et le type de navigateur. Il les utilise pour faire fonctionner et protéger le service, selon ses propres durées de conservation, et peut les traiter hors de l’Union européenne.</li>
<li><b>Analyser les fuites</b>, quand vous le demandez ou si vous activez l’analyse automatique. Le service <a href="https://haveibeenpwned.com/Privacy">Have I Been Pwned</a> reçoit les cinq premiers caractères de l’empreinte SHA-1 de chaque mot de passe. Ils ne permettent pas de le retrouver. Le mot de passe ne part jamais. KEYGUARD y télécharge aussi la liste publique des sites touchés. Ce service voit alors votre adresse IP.</li>
<li><b>Vérifier vos adresses e-mail</b>, seulement si vous l’acceptez et si une clé Have I Been Pwned est configurée. Selon l’abonnement, un fragment d’empreinte ou l’adresse complète part vers ce service.</li>
<li><b>Synchroniser</b>, seulement si vous l’activez, avec la clé donnée par le propriétaire du serveur. Il reçoit des données chiffrées qu’il ne peut pas lire, leur taille et leurs dates.</li>
<li><b>Renouveler un mot de passe</b> avec l’extension. Elle contacte le site du compte concerné, après votre autorisation pour ce site.</li></ul>
${hasForm(c) ? `<h2>Si vous écrivez à l’éditeur</h2>
<p>Le formulaire de contact envoie votre message, et votre adresse e-mail si vous la donnez, à l’hébergeur, qui les garde pour l’éditeur. Un filtre contre le courrier indésirable les examine, avec votre adresse IP. Ils servent seulement à vous répondre et sont effacés sur demande.</p>
` : ''}<h2>L’extension de navigateur</h2>
<p>Elle n’a accès à aucun site par défaut. Elle agit sur l’onglet ouvert quand vous cliquez sur son icône, pour remplir un formulaire. Elle ne lit pas votre historique, ne transmet rien à l’éditeur et ne vend aucune donnée.</p>
<h2>Vos choix</h2>
<p>Tout se fait depuis <i>Paramètres</i> : exporter une sauvegarde chiffrée, effacer le coffre, couper la synchronisation ou l’analyse. Effacer les données du site dans votre navigateur supprime aussi le coffre.</p>
<p>L’éditeur ne détient pas le contenu de votre coffre. Il ne peut donc ni le consulter, ni le corriger, ni le restaurer. Vous pouvez adresser une réclamation à la <a href="https://www.cnil.fr/">CNIL</a> ou à l’autorité de votre pays.</p>
<h2>Limite importante</h2><p>KEYGUARD n’a pas encore fait l’objet d’un audit de sécurité indépendant.</p>
${reachable(c) ? `<h2>Contact</h2><p>${contact(c)}</p>` : ''}`);

const legal = (c: SiteConfig) => page('Mentions légales', `<h2>Éditeur</h2><p>${c.publisher.anonymous ? 'Ce site est édité à titre non professionnel par un particulier, qui a choisi de rester anonyme, comme la loi le permet. L’hébergeur est indiqué ci-dessous.' : `${esc(c.publisher.name)}${c.publisher.address ? `<br>${esc(c.publisher.address)}` : ''}`}${reachable(c) ? `<br>Contact : ${contact(c)}` : ''}</p>
<h2>Hébergeur</h2><p>${[c.host.name, c.host.address, c.host.phone].filter(Boolean).map(esc).join('<br>')}</p>
<h2>Responsabilité</h2><p>KEYGUARD est fourni en l’état, sans garantie, et n’a pas été audité par un tiers. Gardez une sauvegarde de votre coffre et notez votre code de récupération : personne ne peut les reconstituer.</p>
<h2>Marques</h2><p>Les services cités appartiennent à leurs propriétaires et ne sont pas partenaires de KEYGUARD. Les comptes et services de la démo sont fictifs.</p>`);

const contactJs = readFileSync(new URL('contact.js', import.meta.url), 'utf8');
/** Le nom porte l'empreinte : le dossier assets/ est gardé un an par les navigateurs. */
const contactFile = `assets/contact-${createHash('sha256').update(contactJs).digest('hex').slice(0, 10)}.js`;
const contactPage = () => page('Contact', `<p>Une question, un problème, une demande sur vos données ou une faille à signaler ? Écrivez ici.</p>
<p><b>N’indiquez jamais un mot de passe, votre code de récupération ni votre code d’appairage.</b> Personne ne vous les demandera.</p>
<form name="contact" method="POST" data-netlify="true" netlify-honeypot="site-web"><input type="hidden" name="form-name" value="contact"><p hidden><label>Laissez ce champ vide <input name="site-web" tabindex="-1" autocomplete="off"></label></p>
<label for="objet">Sujet</label><select id="objet" name="objet"><option>Question ou problème</option><option>Faille de sécurité</option><option>Données personnelles</option></select>
<label for="message">Message</label><textarea id="message" name="message" rows="8" maxlength="5000" required></textarea>
<label for="email">Votre e-mail, si vous voulez une réponse</label><input id="email" name="email" type="email" maxlength="254" autocomplete="email">
<button type="submit" disabled>Envoyer</button><p role="status"></p></form>
<noscript><p>L’envoi demande JavaScript.</p></noscript>
<p><a href="./confidentialite.html">Ce que devient votre message</a></p>
<script type="module" src="./${contactFile}"></script>`);

const root = new URL('../node_modules/', import.meta.url);
const mit = (who: string) => `MIT License\n\nCopyright (c) ${who}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** Jamais livrées au navigateur. */
const SERVER_ONLY = new Set(['@netlify/database']);

/** Toutes les dépendances embarquées, et celles qu'elles entraînent, avec leur texte de licence. */
export function licences(): string {
  const read = (n: string) => JSON.parse(readFileSync(new URL(`${n}/package.json`, root), 'utf8')) as { version: string; license: string; author?: string | { name: string }; dependencies?: Record<string, string> };
  const seen = new Map<string, string>();
  const visit = (n: string) => {
    if (seen.has(n)) return;
    const p = read(n), files = readdirSync(new URL(`${n}/`, root)).filter(f => /^(licen[cs]e|third_party)/i.test(f));
    let text = files.map(f => readFileSync(new URL(`${n}/${f}`, root), 'utf8').trim()).join('\n\n');
    if (!files.some(f => /^licen/i.test(f))) {
      if (p.license !== 'MIT') throw new Error(`Licence introuvable : ${n}`);
      text = `${mit((typeof p.author === 'string' ? p.author : p.author?.name) ?? `les auteurs de ${n}`)}${text && `\n\n${text}`}`;
    }
    seen.set(n, `${n} ${p.version} (${p.license})\n\n${text}`);
    Object.keys(p.dependencies ?? {}).forEach(visit);
  };
  const own = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };
  Object.keys(own.dependencies).filter(n => !SERVER_ONLY.has(n)).forEach(visit);
  return `KEYGUARD utilise les logiciels et polices ci-dessous. Merci à leurs auteurs.\n\n${[...seen.values()].join(`\n\n${'='.repeat(78)}\n\n`)}\n`;
}

/**
 * Certains hébergeurs ajoutent leurs propres scripts à la page (Netlify gratuit : /.netlify/scripts/hud), et `'self'` les
 * laisserait lire un coffre ouvert. Une fois l'adresse connue, seul le dossier de l'application peut fournir du code.
 */
const onlyOurScripts = (h: Record<string, string>, url: string) => {
  const k = 'Content-Security-Policy', from = "script-src 'self'";
  if (!url || !h[k]) return h;
  if (!h[k].includes(from)) throw new Error('script-src introuvable');
  return { ...h, [k]: h[k].replace(from, `script-src ${url}/assets/`).replace("worker-src 'self'", `worker-src ${url}/sw.js`) };
};

export function siteFiles(c: SiteConfig, headers: Record<string, string>): Record<string, string> {
  const url = base(c), pages = ['', 'confidentialite.html', ...(hasLegal(c) ? ['mentions-legales.html'] : []), ...(hasForm(c) ? ['contact.html'] : [])];
  return {
    'confidentialite.html': relative(privacy(c)),
    ...(hasLegal(c) && { 'mentions-legales.html': relative(legal(c)) }),
    ...(hasForm(c) && { 'contact.html': relative(contactPage()), [contactFile]: contactJs }),
    '404.html': page('Cette page n’existe pas', '<p>L’adresse est peut-être incomplète. <a href="/">Revenir à KEYGUARD</a>.</p>', false),
    'licences.txt': licences(),
    'robots.txt': `User-agent: *\nAllow: /\n${url ? `Sitemap: ${url}/sitemap.xml\n` : ''}`,
    ...(url && { 'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(p => `  <url><loc>${url}/${p}</loc></url>`).join('\n')}\n</urlset>\n` }),
    // Où signaler une faille (RFC 9116). La date oblige à revérifier l'adresse chaque année.
    ...(reachable(c) && { '.well-known/security.txt': `${[c.publisher.contact && `${/^https?:/.test(c.publisher.contact) ? '' : 'mailto:'}${c.publisher.contact}`, hasForm(c) && `${url}/contact.html`].filter(Boolean).map(x => `Contact: ${x}\n`).join('')}Expires: ${new Date(Date.now() + 364 * 86_400_000).toISOString().slice(0, 10)}T00:00:00Z\nPreferred-Languages: fr, en\n${url ? `Canonical: ${url}/.well-known/security.txt\n` : ''}` }),
    // Lu par Netlify et Cloudflare Pages.
    _headers: `/*\n${Object.entries({ ...onlyOurScripts(headers, url), 'Strict-Transport-Security': 'max-age=31536000' }).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n/app.webmanifest\n  Content-Type: application/manifest+json\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
  };
}
