/**
 * Mode hors ligne. Ne garde que les fichiers de l'application, jamais une donnée du coffre ni une réponse du serveur.
 * La page vient du réseau quand il répond : une correction de sécurité n'attend pas. Les autres fichiers portent
 * une empreinte dans leur nom, donc la copie locale est toujours la bonne.
 */
const FILES = __FILES__, CACHE = 'keyguard-__VERSION__';
const root = new URL('./', self.location).href;

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll(FILES.map(f => new Request(new URL(f, root), { cache: 'reload' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('keyguard-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const { request: r } = e, url = r.url.split(/[?#]/)[0];
  if (r.method !== 'GET' || !url.startsWith(root) || url.startsWith(root + 'api/')) return;
  const cached = f => caches.open(CACHE).then(c => c.match(new URL(f, root).href));
  if (r.mode === 'navigate') {
    if (url !== root && url !== root + 'index.html') return;
    e.respondWith((async () => {
      try { const n = await fetch(r, { signal: AbortSignal.timeout(4000) }); if (n.ok) return n; } catch { /* hors ligne */ }
      return (await cached('index.html')) ?? Response.error();
    })());
  } else {
    const f = url.slice(root.length);
    if (FILES.includes(f)) e.respondWith(cached(f).then(c => c ?? fetch(r)));
  }
});
