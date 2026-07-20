/*!
 * Word Battler RPG - Service Worker
 * Strategy:
 *   - Navigations (HTML):   network-first (fall back to cache when offline)
 *   - Static assets:        cache-first (fall back to network)
 * Bump CACHE_NAME on every release so the activate step purges old caches.
 */
const CACHE_NAME = 'word-rpg-v6';
const ASSETS = [
    './',
    './index.html',
    './style.css',
    './gameLogic.js',
    './leaderboard.js',
    './game.js',
    './words.js',
    './favicon.svg',
    './manifest.json'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
    );
    // Take over from the old SW as soon as possible.
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const request = event.request;

    // Only handle GET requests from same-origin.
    if (request.method !== 'GET') return;

    // Navigations (page loads): network-first so users get updates.
    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                    return response;
                })
                .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
        );
        return;
    }

    // Everything else: cache-first, fall back to network.
    event.respondWith(
        caches.match(request).then((cached) => cached || fetch(request))
    );
});
