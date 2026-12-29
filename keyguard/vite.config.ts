/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** `wasm-unsafe-eval` : requis pour Argon2id (WebAssembly). Aucun script distant, une seule source externe, Have I Been Pwned. */
const CSP = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  "font-src 'self'", "manifest-src 'self'", "worker-src 'self'", "connect-src 'self' https://api.pwnedpasswords.com https://haveibeenpwned.com", "base-uri 'none'", "form-action 'none'",
].join('; ');

const csp = (): Plugin => ({
  name: 'keyguard-csp', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
});

/** Manifest V3. Aucun accès aux sites par défaut : chaque adresse est demandée au moment utile. */
const manifest = (): Plugin => ({
  name: 'keyguard-manifest',
  generateBundle() {
    // Réservé aux tests automatisés, qui ne peuvent pas cliquer sur la demande d'autorisation du navigateur.
    const granted = process.env.KEYGUARD_E2E_HOSTS?.split(',');
    this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify({
      manifest_version: 3, name: 'KEYGUARD', version: '0.6.0', minimum_chrome_version: '120',
      description: 'Coffre de mots de passe chiffré, remplissage et rotation automatique vérifiée.',
      action: { default_popup: 'popup.html', default_title: 'KEYGUARD' }, icons: { 48: 'icon-48.png', 128: 'icon-128.png' },
      permissions: ['activeTab', 'scripting'], optional_host_permissions: ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*'],
      ...(granted && { host_permissions: granted }),
      content_security_policy: { extension_pages: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
    }, null, 2) });
    for (const n of [48, 128]) this.emitFile({ type: 'asset', fileName: `icon-${n}.png`, source: readFileSync(new URL(`src/extension/icon-${n}.png`, import.meta.url)) });
  },
});

/** Application installable : manifeste, icônes, et liste exacte des fichiers à garder hors ligne. */
const installable = (): Plugin => ({
  name: 'keyguard-installable', apply: 'build',
  transformIndexHtml: () => [
    { tag: 'link', attrs: { rel: 'manifest', href: './app.webmanifest' }, injectTo: 'head' }, { tag: 'link', attrs: { rel: 'apple-touch-icon', href: './icon-192.png' }, injectTo: 'head' },
    { tag: 'meta', attrs: { name: 'theme-color', content: '#08090b' }, injectTo: 'head' },
  ],
  writeBundle({ dir }) {
    const icon = (n: string, sizes: string, purpose: string) => ({ src: `./${n}.png`, sizes, type: 'image/png', purpose });
    writeFileSync(`${dir}/app.webmanifest`, JSON.stringify({ name: 'KEYGUARD', short_name: 'KEYGUARD', description: 'Coffre de mots de passe chiffré, avec rotation vérifiée.', lang: 'fr', id: './', start_url: './', scope: './', display: 'standalone', background_color: '#08090b', theme_color: '#08090b',
      icons: [icon('icon-192', '192x192', 'any'), icon('icon-512', '512x512', 'any'), icon('icon-maskable-512', '512x512', 'maskable')] }));
    for (const n of ['icon-192', 'icon-512', 'icon-maskable-512']) writeFileSync(`${dir}/${n}.png`, readFileSync(new URL(`src/platform/web/icons/${n}.png`, import.meta.url)));
    const files = ['index.html', 'app.webmanifest', 'icon-192.png', ...readdirSync(`${dir}/assets`).map(f => `assets/${f}`)];
    const version = createHash('sha256'); for (const f of files) version.update(readFileSync(`${dir}/${f}`));
    writeFileSync(`${dir}/sw.js`, readFileSync(new URL('src/platform/web/sw.js', import.meta.url), 'utf8').replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', version.digest('hex').slice(0, 16)));
  },
});

export default defineConfig(({ mode }) => {
  // « single » : un seul fichier HTML pour partager la démo ; la CSP y est celle de l'hébergeur.
  const single = mode === 'single', extension = mode === 'extension';
  return {
    base: './',
    plugins: [react(), single ? viteSingleFile() : extension ? manifest() : [csp(), installable()]],
    build: { target: 'es2023', outDir: single ? 'dist-single' : extension ? 'dist-extension' : 'dist', ...(extension && { modulePreload: false, rollupOptions: { input: ['index.html', 'popup.html'] } }), assetsInlineLimit: single ? 1e8 : 0, chunkSizeWarningLimit: 1200 },
    preview: { headers: { 'Content-Security-Policy': `${CSP}; frame-ancestors 'none'`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } },
    test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30_000 },
  };
});
