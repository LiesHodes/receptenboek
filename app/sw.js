// Bewaart de app zelf op het apparaat, zodat hij direct opent en zonder internet werkt.
// Bij publicatie vervangt GitHub Actions de versie hieronder; dan halen apparaten alles opnieuw op.
const VERSION = 'dev';
const CACHE = `receptenboek-${VERSION}`;
const FILES = [
  './', './config.json', './manifest.webmanifest', './css/app.css', './fonts/figtree.woff2', './vendor/supabase.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  './js/main.js', './js/ui.js', './js/domain.js', './js/store.js', './js/model.js', './js/cloud.js', './js/import.js',
  './js/views/shared.js', './js/views/books.js', './js/views/book.js', './js/views/editor.js', './js/views/list.js', './js/views/manage.js', './js/views/account.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('receptenboek-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'activeer') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Verzoeken naar Supabase gaan nooit door deze cache.
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  const cached = () => caches.open(CACHE).then((c) => c.match(key, { ignoreSearch: true }));
  e.respondWith(VERSION === 'dev'
    ? fetch(e.request).catch(cached)
    : cached().then((r) => r || fetch(e.request)));
});
