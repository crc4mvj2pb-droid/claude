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
  it('un particulier anonyme n’est pas nommé', () => {
    const f = siteFiles({ ...full, publisher: { ...full.publisher, name: 'Nom Caché', anonymous: true } }, headers);
    expect(JSON.stringify(f)).not.toContain('Nom Caché');
  });
  it('chaque dépendance embarquée a son texte de licence', () => { const t = licences(); for (const n of ['react ', 'scheduler ', 'three ', 'fastest-levenshtein ', '@zxcvbn-ts/dictionary-compression ', '@fontsource-variable/geist ']) expect(t).toContain(`\n${n}`); });
});
