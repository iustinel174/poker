/* RIVER service worker (generated at build time by vite.config.ts from scripts/sw-template.js).
 * Every built file is precached on install, so the whole game works offline after the first visit.
 * Pages: network first (fresh deploys arrive), falling back to the cached app when offline or slow.
 * Hashed assets: cache first. */
const VERSION = '__VERSION__';
const CACHE = `river-${VERSION}`;
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('river-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// ignoreVary: module scripts send an Origin header and some hosts answer with "Vary: Origin",
// which would otherwise make every cached asset miss when offline.
const MATCH = { ignoreSearch: true, ignoreVary: true };
const appShell = () => caches.open(CACHE).then((c) => c.match('./', MATCH));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Network first, but never leave the player staring at a blank screen on a bad connection.
    e.respondWith(
      new Promise((resolve) => {
        let settled = false;
        const fallback = () =>
          appShell().then((hit) => {
            if (!settled && hit) {
              settled = true;
              resolve(hit);
            }
            return hit;
          });
        const timer = setTimeout(fallback, 3500);
        fetch(req)
          .then((res) => {
            clearTimeout(timer);
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put('./', copy));
            }
            if (!settled) {
              settled = true;
              resolve(res);
            }
          })
          .catch(() => {
            clearTimeout(timer);
            fallback().then((hit) => {
              if (!settled) {
                settled = true;
                resolve(hit || Response.error());
              }
            });
          });
      }),
    );
    return;
  }

  e.respondWith(
    caches.match(req, MATCH).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
