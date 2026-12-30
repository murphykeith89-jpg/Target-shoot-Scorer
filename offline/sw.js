// Saves the whole app on the phone and always opens it from there. VERSION changes whenever a file does.
const VERSION = '/*VERSION*/', FILES = [/*FILES*/], MINE = 'target-league-';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(MINE + VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(MINE) && k !== MINE + VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(MINE + VERSION).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
