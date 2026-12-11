/* Veilnote Hand-Written Service Worker */

const CACHE_VERSION = 'veilnote-v20';
const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/assets/css/tokens.css',
  '/assets/css/base.css',
  '/assets/css/components.css',
  '/assets/css/editor.css',
  '/assets/css/board.css',
  '/assets/css/social.css',
  '/assets/css/print.css',
  '/assets/fonts/fraunces-latin.woff2',
  '/assets/fonts/inter-latin.woff2',
  '/assets/fonts/jetbrains-mono-latin.woff2',
  '/assets/icons/lucide-sprite.svg',
  '/assets/icons/icon-192.svg',
  '/assets/icons/icon-512.svg',
  '/assets/sounds/chime.wav',
  '/assets/sounds/bell.wav',
  '/assets/sounds/dew.wav',
  '/assets/sounds/harp.wav',
  '/assets/sounds/marimba.wav',
  '/assets/sounds/ripple.wav',
  '/assets/sounds/solstice.wav',
  '/assets/sounds/warmth.wav',
  '/assets/sounds/alert_pulse.wav',
  '/assets/sounds/alert_siren.wav',
  '/assets/sounds/alert_loud.wav',
  '/assets/js/app.js',
  '/assets/js/core/idb.js',
  '/assets/js/core/auth.js',
  '/assets/js/core/sync.js',
  '/assets/js/core/crypto.js',
  '/assets/js/core/vault.js',
  '/assets/js/ui/icons.js',
  '/assets/js/ui/components.js',
  '/assets/js/ui/charts.js',
  '/assets/js/modules/notes.js',
  '/assets/js/modules/editor.js',
  '/assets/js/modules/clipboard.js',
  '/assets/js/modules/tasks.js',
  '/assets/js/modules/reminders.js',
  '/assets/js/modules/habits.js',
  '/assets/js/modules/streaks.js',
  '/assets/js/modules/ai.js',
  '/assets/js/modules/media.js',
  '/assets/js/modules/social.js',
  '/assets/js/modules/social/index.js',
  '/assets/js/modules/social/profile.js',
  '/assets/js/modules/social/queue.js',
  '/assets/js/modules/social/friends.js',
  '/assets/js/modules/social/notifications.js',
  '/assets/js/modules/social/share.js',
  '/assets/js/modules/social/consistency.js',
  '/assets/js/modules/social/gamification.js',
  '/assets/js/modules/social/gallery.js',
  '/assets/js/modules/social/admin.js',
  '/assets/js/modules/board.js',
  '/assets/js/modules/board_brushes.js',
  '/assets/js/modules/board_palettes.js',
  '/assets/js/modules/settings.js',
  '/assets/covers/mountains-1.jpg',
  '/assets/covers/cars-1.jpg',
  '/assets/covers/programming-1.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ includeUncontrolled: true }))
      .then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: 'SW_UPDATED', version: CACHE_VERSION });
        }
      })
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API calls or sw.js itself
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') {
    return;
  }

  // Navigation: network-first with offline shell fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // App code (JS/CSS): network-first so deployed updates reach devices immediately, offline falls back to cache
  if (url.pathname.startsWith('/assets/js/') || url.pathname.startsWith('/assets/css/')) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(request, copy));
          }
          return res;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Fonts, icons, sounds, covers: cache-first
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(request, copy));
        }
        return res;
      });
    })
  );
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'veilnote-sync') {
    event.waitUntil(
      self.clients.matchAll({ includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: 'TRIGGER_SYNC' });
        }
      })
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = { title: 'Veilnote', body: 'You have a reminder' };
  try {
    if (event.data) payload = event.data.json();
  } catch {
    // Fallback to neutral text
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Veilnote', {
      body: payload.body || 'You have a reminder',
      icon: '/assets/icons/icon-192.svg',
      tag: `veilnote-push-${payload.id || Date.now()}`,
      vibrate: payload.vibrate ? [120, 60, 120] : undefined,
      data: payload,
      actions: [
        { action: 'done', title: 'Done' },
        { action: 'snooze', title: 'Snooze 10m' },
      ],
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      if (clients.length > 0) {
        clients[0].focus();
        clients[0].postMessage({
          type: 'NOTIFICATION_ACTION',
          action: event.action || 'open',
          data: event.notification.data || {},
        });
        return;
      }
      return self.clients.openWindow('/');
    })
  );
});
