// Fait marcher l'appli sans internet et la met à jour toute seule.
// Aucun numéro de version à changer : les fichiers en ligne sont comparés
// à la copie du téléphone. Les données (localStorage) ne sont jamais touchées ici.
const CACHE = 'carnet-muscu-fichiers';
const FILES = [
  './', 'style.css', 'app.js', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png',
];

// Télécharge tous les fichiers. Échoue si un seul manque : on ne mélange pas deux versions.
function download() {
  return Promise.all(FILES.map(async (file) => {
    const res = await fetch(file, { cache: 'no-cache' });
    if (!res.ok || res.redirected) throw new Error('Téléchargement impossible : ' + file);
    return [file, res];
  }));
}

async function refresh() {
  const files = await download();
  const cache = await caches.open(CACHE);
  let changed = false;
  for (const [file, res] of files) {
    const old = await cache.match(file);
    if (!old || (await old.text()) !== (await res.clone().text())) changed = true;
  }
  if (changed) await Promise.all(files.map(([file, res]) => cache.put(file, res)));
  return changed;
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(refresh());
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

let running = null;
self.addEventListener('message', (e) => {
  if (e.data !== 'verifier') return;
  running = running || refresh().catch(() => false).finally(() => { running = null; });
  e.waitUntil(running.then((changed) => {
    if (changed && e.source) e.source.postMessage('nouvelle-version');
  }));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
    if (!hit) return fetch(request);
    // Sans ceci, le navigateur garde l'ancien fichier en mémoire quand l'appli se recharge.
    const headers = new Headers(hit.headers);
    headers.set('Cache-Control', 'no-store');
    return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
  })());
});
