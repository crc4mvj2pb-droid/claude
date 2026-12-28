/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** `wasm-unsafe-eval` : requis pour Argon2id (WebAssembly). Aucun script distant, une seule destination réseau. */
const CSP = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  "font-src 'self'", "connect-src 'self' https://api.pwnedpasswords.com", "base-uri 'none'", "form-action 'none'",
].join('; ');

const csp = (): Plugin => ({
  name: 'keyguard-csp', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
});

export default defineConfig(({ mode }) => {
  // « single » : un seul fichier HTML pour partager la démo ; la CSP y est celle de l'hébergeur.
  const single = mode === 'single';
  return {
    base: './',
    plugins: [react(), single ? viteSingleFile() : csp()],
    build: { target: 'es2023', outDir: single ? 'dist-single' : 'dist', assetsInlineLimit: single ? 1e8 : 0, chunkSizeWarningLimit: 1200 },
    preview: { headers: { 'Content-Security-Policy': `${CSP}; frame-ancestors 'none'`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } },
    test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30_000 },
  };
});
