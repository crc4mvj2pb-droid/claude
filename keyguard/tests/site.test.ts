import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { headTags, licences, siteFiles, type SiteConfig } from '../scripts/site';

const empty: SiteConfig = { url: '', publisher: { name: '', contact: '', address: '', anonymous: false }, host: { name: '', address: '', phone: '' } };
const full: SiteConfig = { url: 'https://coffre.example/', publisher: { name: 'Atelier <Test>', contact: 'contact@coffre.example', address: '1 rue Fictive', anonymous: false }, host: { name: 'Hébergeur', address: '2 rue Fictive', phone: '' } };
const headers = { 'X-Content-Type-Options': 'nosniff' };

describe('pages du site', () => {
  it('sans éditeur renseigné : aucune mention légale, aucune adresse inventée', () => {
    const f = siteFiles(empty, headers);
    expect(Object.keys(f)).not.toContain('mentions-legales.html'); expect(f['sitemap.xml']).toBeUndefined(); expect(f['.well-known/security.txt']).toBeUndefined();
    expect(headTags(empty).some(t => 'property' in t.attrs && t.attrs.property === 'og:image')).toBe(false);
  });
  it('renseigné : tout est présent, échappé et cohérent', () => {
    const f = siteFiles(full, headers);
    expect(f['mentions-legales.html']).toContain('Atelier &#60;Test&#62;'); expect(f['mentions-legales.html']).toContain('Hébergeur');
    expect(f['sitemap.xml']).toContain('https://coffre.example/mentions-legales.html'); expect(f['.well-known/security.txt']).toMatch(/^Contact: mailto:contact@coffre\.example\nExpires: \d{4}/);
    expect(f._headers).toContain('  X-Content-Type-Options: nosniff'); expect(JSON.stringify(headTags(full))).toContain('https://coffre.example/partage.jpg');
  });
  it('adresse connue : aucun script ajouté par l’hébergeur ne passe', () => {
    const csp = { 'Content-Security-Policy': "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'" };
    expect(siteFiles(full, csp)._headers).toContain("script-src https://coffre.example/assets/ 'wasm-unsafe-eval'"); expect(siteFiles(empty, csp)._headers).toContain("script-src 'self'");
  });
  it('particulier anonyme sans contact : l’hébergeur suffit', () => {
    const f = siteFiles({ ...full, publisher: { ...empty.publisher, anonymous: true } }, headers); expect(f['mentions-legales.html']).toContain('rester anonyme'); expect(f['mentions-legales.html']).toContain('2 rue Fictive'); expect(f['mentions-legales.html']).not.toContain('Contact');
  });
  it('le style des pages annexes correspond à l’empreinte autorisée, et aucun style libre n’est permis', () => {
    const csp = (JSON.parse(readFileSync(new URL('../server/security-headers.json', import.meta.url), 'utf8')) as Record<string, string>)['Content-Security-Policy']!;
    const css = /<style>([\s\S]*?)<\/style>/.exec(siteFiles(full, headers)['404.html']!)![1]!;
    expect(csp).toContain(`'sha256-${createHash('sha256').update(css).digest('base64')}'`); expect(csp).not.toContain('unsafe-inline');
    expect(siteFiles(full, { 'Content-Security-Policy': csp })._headers).toContain('worker-src https://coffre.example/sw.js');
  });
  it('formulaire de contact : page, lien et signalement de faille, sans adresse e-mail', () => {
    const f = siteFiles({ ...full, contactForm: true, publisher: { ...empty.publisher, anonymous: true } }, headers), js = Object.keys(f).find(k => k.startsWith('assets/contact-'))!;
    expect(f['contact.html']).toContain(`src="./${js}"`); expect(f['contact.html']).toContain('data-netlify="true"'); expect(f['mentions-legales.html']).toContain('contact.html'); expect(f['confidentialite.html']).toContain('Si vous écrivez');
    expect(f['.well-known/security.txt']).toMatch(/^Contact: https:\/\/coffre\.example\/contact\.html\nExpires: /); expect(JSON.stringify(f)).not.toContain('mailto:');
    expect(siteFiles(full, headers)['contact.html']).toBeUndefined();
  });
  it('un particulier anonyme n’est pas nommé', () => {
    const f = siteFiles({ ...full, publisher: { ...full.publisher, name: 'Nom Caché', anonymous: true } }, headers);
    expect(JSON.stringify(f)).not.toContain('Nom Caché');
  });
  it('chaque dépendance embarquée a son texte de licence', () => { const t = licences(); for (const n of ['react ', 'scheduler ', 'three ', 'fastest-levenshtein ', '@zxcvbn-ts/dictionary-compression ', '@fontsource-variable/geist ']) expect(t).toContain(`\n${n}`); });
});
