/* Veilnote Hand-Written Service Worker */

const CACHE_VERSION = 'veilnote-v39';
const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/assets/css/tokens.css',
  '/assets/css/base.css',
  '/assets/css/motion.css',
  '/assets/css/components.css',
  '/assets/css/editor.css',
  '/assets/css/board.css',
  '/assets/css/social.css',
  '/assets/css/print.css',
  '/assets/fonts/fraunces-latin.woff2',
  '/assets/fonts/inter-latin.woff2',
  '/assets/fonts/jetbrains-mono-latin.woff2',
  '/assets/icons/lucide-sprite.svg',
  '/assets/icons/favicon.svg',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
  '/assets/icons/icon-192.svg',
  '/assets/icons/icon-512.svg',
  '/assets/icons/notification-badge.png',
  '/assets/icons/notification-icon.png',
  '/assets/brand/mark-dark.svg',
  '/assets/brand/mark-light.svg',
  '/assets/brand/mark-mono.svg',
  '/assets/brand/mark-animated.svg',
  '/assets/brand/google-g.svg',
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
  '/assets/js/motion/index.js',
  '/assets/js/motion/tokens.js',
  '/assets/js/motion/scheduler.js',
  '/assets/js/motion/spring.js',
  '/assets/js/motion/gestures.js',
  '/assets/js/motion/flip.js',
  '/assets/js/motion/haptics.js',
  '/assets/js/motion/press.js',
  '/assets/js/motion/sheet.js',
  '/assets/js/motion/nav.js',
  '/assets/js/motion/lists.js',
  '/assets/js/motion/controls.js',
  '/assets/js/motion/features.js',
  '/assets/js/motion/loaders.js',
  '/assets/js/motion/intro.js',
  '/assets/js/motion/onboarding.js',
  '/assets/js/motion/motion_lab.js',
  '/assets/js/core/idb.js',
  '/assets/js/core/native_bridge.js',
  '/assets/js/core/auth.js',
  '/assets/js/core/sync.js',
  '/assets/js/core/crypto.js',
  '/assets/js/core/vault.js',
  '/assets/js/core/backup.js',
  '/assets/js/core/offline.js',
  '/assets/js/core/i18n.js',
  '/assets/js/ui/icons.js',
  '/assets/js/ui/components.js',
  '/assets/js/ui/charts.js',
  '/assets/js/modules/notes.js',
  '/assets/js/modules/editor.js',
  '/assets/js/modules/clipboard.js',
  '/assets/js/modules/tasks.js',
  '/assets/js/modules/reminders.js',
  '/assets/js/modules/notification_composer.js',
  '/assets/js/modules/push_client.js',
  '/assets/js/modules/notification_health.js',
  '/assets/js/modules/recovery.js',
  '/assets/js/modules/component_gallery.js',
  '/assets/js/modules/habits.js',
  '/assets/js/modules/streaks.js',
  '/assets/js/modules/ai.js',
  '/assets/js/modules/voice_cleanup.js',
  '/assets/js/modules/voice_flow.js',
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
  '/assets/js/modules/callbreak_engine.js',
  '/assets/js/modules/callbreak.js',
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
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith('veilnote-v') && k !== CACHE_VERSION)
          .map((k) => caches.delete(k))
      ))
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

const SW_QUEUE_DB = 'veilnote-sw-queue';
const SW_QUEUE_STORE = 'actions';

function openSwQueueDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SW_QUEUE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(SW_QUEUE_STORE)) {
        req.result.createObjectStore(SW_QUEUE_STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function queueOfflineAction(entry) {
  const db = await openSwQueueDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(SW_QUEUE_STORE, 'readwrite');
    tx.objectStore(SW_QUEUE_STORE).add(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  if (self.registration.sync) {
    await self.registration.sync.register('veilnote-push-actions').catch(() => {});
  }
}

async function replayOfflineActions() {
  const db = await openSwQueueDb();
  const items = await new Promise((resolve, reject) => {
    const tx = db.transaction(SW_QUEUE_STORE, 'readonly');
    const req = tx.objectStore(SW_QUEUE_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  for (const item of items) {
    const res = await fetch('/api/push/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item.payload),
    });
    if (res.ok || res.status === 401 || res.status === 404) {
      await new Promise((resolve) => {
        const tx = db.transaction(SW_QUEUE_STORE, 'readwrite');
        tx.objectStore(SW_QUEUE_STORE).delete(item.id);
        tx.oncomplete = () => resolve();
      });
    }
  }
}

function sanitizeDeepLink(rawUrl) {
  const fallback = '/';
  if (typeof rawUrl !== 'string') return fallback;
  if (/^\/(\?tab=(notes|tasks|habits|board|social|settings|profile)(&id=[0-9a-zA-Z_-]+)?)?$/.test(rawUrl)) {
    return rawUrl;
  }
  return fallback;
}

function sendAck(occurrenceId, eventName) {
  if (!occurrenceId) return Promise.resolve();
  return fetch('/api/push/ack', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ occurrence_id: occurrenceId, event: eventName }),
  }).catch(() => {});
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'veilnote-sync') {
    event.waitUntil(
      self.clients.matchAll({ includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: 'TRIGGER_SYNC' });
        }
      })
    );
  } else if (event.tag === 'veilnote-push-actions') {
    event.waitUntil(replayOfflineActions().catch(() => {}));
  }
});

self.addEventListener('push', (event) => {
  let payload = null;
  try {
    if (event.data) payload = event.data.json();
  } catch {
    payload = null;
  }

  const safe = payload && typeof payload === 'object' ? payload : {};
  if (safe.cancel_tag) {
    event.waitUntil(
      self.registration.getNotifications({ tag: safe.cancel_tag }).then((list) => {
        for (const n of list) n.close();
      })
    );
    return;
  }

  const title = typeof safe.title === 'string' && safe.title.trim() ? safe.title : 'Veilnote';
  const body = typeof safe.body === 'string' && safe.body.trim() ? safe.body : 'You have a reminder in Veilnote';
  const tag = typeof safe.tag === 'string' && safe.tag ? safe.tag : `veilnote-push-${safe.occurrence_id || Date.now()}`;

  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body,
      icon: '/assets/icons/notification-icon.png',
      badge: '/assets/icons/notification-badge.png',
      tag,
      renotify: true,
      timestamp: Number(safe.timestamp) || Date.now(),
      requireInteraction: Boolean(safe.requireInteraction),
      vibrate: safe.vibrate ? [120, 60, 120] : undefined,
      data: {
        occurrence_id: safe.occurrence_id || null,
        reminder_id: safe.reminder_id || null,
        url: sanitizeDeepLink(safe.url),
        action_token: safe.action_token || '',
        is_vault: Boolean(safe.is_vault),
      },
      actions: safe.hideActions ? [] : [
        { action: 'done', title: 'Done' },
        { action: 'snooze', title: 'Snooze 10m' },
      ],
    });
    await sendAck(safe.occurrence_id, 'delivered');
  })());
});

self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data || {};
  const action = event.action || 'open';
  event.notification.close();

  if ((action === 'done' || action === 'snooze') && data.action_token) {
    const reqPayload = {
      action_token: data.action_token,
      action,
      snooze_min: 10,
    };
    event.waitUntil(
      fetch('/api/push/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqPayload),
      }).then((res) => {
        if (!res.ok) throw new Error('Action failed');
      }).catch(() => queueOfflineAction({ payload: reqPayload, ts: Date.now() }))
    );
    return;
  }

  const targetUrl = sanitizeDeepLink(data.url);
  event.waitUntil((async () => {
    await sendAck(data.occurrence_id, 'opened');
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if ('focus' in client) {
        await client.focus();
        client.postMessage({ type: 'NOTIFICATION_ACTION', action, data });
        return;
      }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});

self.addEventListener('notificationclose', (event) => {
  const data = event.notification.data || {};
  event.waitUntil(sendAck(data.occurrence_id, 'dismissed'));
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        client.postMessage({ type: 'PUSH_SUBSCRIPTION_CHANGED' });
      }
    })
  );
});
