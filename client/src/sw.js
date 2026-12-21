/* global self, caches, clients */
// The service worker: opens the app without a network, and shows wicket notifications.
// The build fills in the version and the list of files.
const CACHE = 'krikbuzz-__VERSION__';
const FILES = ['__FILES__'];
const PAGE_TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Never answer for the API: an old score that looks live would be worse than none. The
  // app keeps its own copy and says how old it is.
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api')) return;
  if (event.request.mode === 'navigate') event.respondWith(page(event.request));
  else if (FILES.includes(url.pathname) || url.pathname.startsWith('/assets/')) event.respondWith(file(event.request));
});

// The newest page if the network answers in time, otherwise the saved one.
async function page(request) {
  const saved = await caches.match('/');
  try {
    const signal = saved ? AbortSignal.timeout(PAGE_TIMEOUT_MS) : undefined;
    const response = await fetch(request, { signal });
    if (response.ok || !saved) return response;
  } catch (err) {
    if (!saved) throw err;
  }
  return saved;
}

// Files with these names never change, so a saved one is always right.
async function file(request) {
  const saved = await caches.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('push', (event) => {
  const { title, body, matchId } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/badge.png',
      tag: `match-${matchId}`, // a new wicket replaces the last one instead of piling up
      renotify: true,
    }),
  );
});

// Goes to the open page, or opens one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients
      .matchAll({ type: 'window' })
      .then((pages) => (pages.length ? pages[0].focus() : clients.openWindow('/'))),
  );
});
