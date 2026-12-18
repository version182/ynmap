const CACHE_NAME = 'ynmap-shell-v9110';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css?v=9110',
  './js/main.js?v=9110',
  './js/imagery.js?v=9110',
  './js/segments.js?v=9110',
  './js/nearby.js?v=9110',
  './js/routes.js?v=9110',
  './js/road-types.js?v=9110',
  './js/sign-data.js?v=9110',
  './js/sign-frames.js?v=9110',
  './js/restrictions.js?v=9110',
  './js/schedule.js?v=9110',
  './js/speed.js?v=9110',
  "./js/drive.js?v=9110",
  './js/profile.js?v=9110',
  './js/sign-book.js?v=9110',
  './js/navigation.js?v=9110',
  './js/places.js?v=9110',
  './js/hazards.js?v=9110',
  './js/api.js?v=9110',
  './js/config.js',
  './js/corridor.js?v=9110',
  './js/geo.js',
  './js/guidance.js',
  './js/stations.js?v=9110',
  './js/storage.js',
  './js/weather.js',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Không cache API động và stations-vn.json (đã lưu trong IndexedDB)
  if (url.pathname.startsWith('/rules/') || url.pathname.startsWith('/api/') || url.pathname.endsWith('/cameras-hcm.json') || url.pathname.endsWith('/road-vn.json') || url.pathname.endsWith('/stations-vn.json')) {
    return;
  }

  // Network-first cho tài liệu HTML để luôn nhận bản cập nhật mới nhất
  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  // Stale-while-revalidate cho tài nguyên tĩnh nội bộ
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
