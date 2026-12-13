/*
 * Chess Arena service worker: makes the site installable and keeps it opening without a connection.
 *  - Built files (/assets/*, named by their content) come from the cache once seen.
 *  - Pages always try the network first; offline, the last saved app page opens instead.
 *  - The API, uploads and anything from other sites are never cached here.
 * The server fills in VERSION from the build, so each deploy replaces the old caches.
 */
const VERSION = '__VERSION__';
const SHELL = `shell-${VERSION}`;
const ASSETS = `assets-${VERSION}`;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL).then(cache => cache.add(new Request('/', { cache: 'reload' }))).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key !== SHELL && key !== ASSETS).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

const skip = path => path.startsWith('/api/') || path.startsWith('/media/') || path.startsWith('/.well-known/') || path === '/sw.js';

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || skip(url.pathname)) return;

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.open(ASSETS).then(async cache => {
      const hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    }));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      // keep the newest app page for offline use
      if (response.ok && url.pathname === '/') { const copy = response.clone(); caches.open(SHELL).then(cache => cache.put('/', copy)); }
      return response;
    }).catch(async () => (await caches.match('/', { cacheName: SHELL })) || Response.error()));
  }
});

/*
 * Notifications (daily reminder, "your bot is ready"). The server sends { title, body, url, tag };
 * tapping one opens that page in the app. A bot-ready notice is not shown while the site is on screen,
 * because the page already says so.
 */
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil((async () => {
    if (data.skipIfOpen) {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (windows.some(client => client.visibilityState === 'visible')) return;
    }
    await self.registration.showNotification(data.title || 'Chess Arena', {
      body: data.body || '',
      tag: data.tag || undefined,
      icon: '/icons/icon-192.png',
      dir: 'auto',
      data: { url: data.url || '/' },
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  let target = '/';
  try { const url = new URL(event.notification.data?.url || '/', self.location.origin); if (url.origin === self.location.origin) target = url.href; } catch { /* keep the home page */ }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(client => client.url.startsWith(self.location.origin));
    if (open) {
      try { const moved = await open.navigate(target); await (moved || open).focus(); return; } catch { /* not controlled: open a new one */ }
    }
    await self.clients.openWindow(target);
  })());
});
