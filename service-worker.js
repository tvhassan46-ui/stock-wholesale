/* stock service worker — cache static shell, network-first for data pages. */
const VERSION = 'stock-v1.4.0';
const SHELL = [
  '/',
  '/index.html',
  '/admin.html',
  '/offline.html',
  '/manifest.json',
  '/css/base.css',
  '/css/app.css',
  '/css/admin.css',
  '/js/config.js',
  '/js/icons.js',
  '/js/i18n.js',
  '/js/ui.js',
  '/js/data.js',
  '/js/demo.js',
  '/js/app.js',
  '/js/admin.js',
  '/js/invoice.js',
  '/assets/logo.svg',
  '/assets/icon-192.png',
  '/assets/icon-512.png',
  '/assets/banners/banner-1.svg',
  '/assets/banners/banner-2.svg',
  '/assets/banners/banner-3.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // never cache Supabase API, auth or realtime traffic
  if (url.origin !== self.location.origin) {
    if (/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net|esm\.sh/.test(url.host)) {
      event.respondWith(
        caches.match(request).then((hit) => hit || fetch(request).then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(request, copy));
          return res;
        }).catch(() => hit)),
      );
    }
    return;
  }
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/rest/')) return;

  // navigations: network first, fall back to cache then offline page
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(request, copy));
          return res;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('/offline.html'))),
    );
    return;
  }

  // code and styles: network first so a deploy is picked up on the next load
  if (/\.(?:js|css|json|html)$/.test(url.pathname)) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) caches.open(VERSION).then((c) => c.put(request, res.clone()));
          return res;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('/offline.html'))),
    );
    return;
  }

  // static: cache first, refresh in background
  event.respondWith(
    caches.match(request).then((hit) => {
      const network = fetch(request).then((res) => {
        if (res.ok) caches.open(VERSION).then((c) => c.put(request, res.clone()));
        return res;
      }).catch(() => hit);
      return hit || network;
    }),
  );
});
