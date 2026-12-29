// Service Worker · Kettlebell 6 kg Guía 3D
// IMPORTANTE: en CADA cambio de la app sube el número de versión; si no, el celular sigue con la anterior.
const CACHE_PREFIX = 'kettlebell-6kg-';
const CACHE_NAME = CACHE_PREFIX + 'v1.9.0';
const LOCAL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './vendor/three.min.js',
  './vendor/fonts/big-shoulders.woff2',
  './vendor/fonts/barlow-500.woff2',
  './vendor/fonts/barlow-600.woff2',
  './vendor/fonts/barlow-700.woff2',
  './vendor/voz/voz.json',
  './vendor/voz/voz.bin',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  // cache: 'reload' evita guardar copias viejas de la caché HTTP (GitHub Pages las retiene 10 min)
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(LOCAL_ASSETS.map((url) => new Request(url, { cache: 'reload' })))
    )
  );
});

self.addEventListener('activate', (event) => {
  // Solo borra versiones viejas de ESTA app: otras apps de tu GitHub Pages comparten el origen
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Primero lo guardado (abre al instante, con o sin señal). La versión nueva llega con el aviso "Actualizar".
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const path = new URL(req.url).pathname;
  const scope = new URL(self.registration.scope).pathname;
  const isApp = req.mode === 'navigate' && (path === scope || path === scope + 'index.html');

  event.respondWith(
    caches.open(CACHE_NAME)
      .then((cache) => cache.match(isApp ? './index.html' : req))
      .then((cached) => cached || fetch(req))
  );
});
