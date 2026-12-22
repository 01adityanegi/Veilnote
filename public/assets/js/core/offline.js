/**
 * Veilnote Offline Readiness, Persistent Storage & Quota Safety Manager
 */

import { idbGetAll, setSetting } from './idb.js';

export const CRITICAL_OFFLINE_URLS = [
  '/',
  '/manifest.json',
  '/assets/css/tokens.css',
  '/assets/css/base.css',
  '/assets/css/motion.css',
  '/assets/css/components.css',
  '/assets/css/editor.css',
  '/assets/css/board.css',
  '/assets/css/social.css',
  '/assets/fonts/fraunces-latin.woff2',
  '/assets/fonts/inter-latin.woff2',
  '/assets/fonts/jetbrains-mono-latin.woff2',
  '/assets/icons/lucide-sprite.svg',
  '/assets/js/app.js',
  '/assets/js/core/idb.js',
  '/assets/js/core/auth.js',
  '/assets/js/core/sync.js',
  '/assets/js/core/crypto.js',
  '/assets/js/core/vault.js',
  '/assets/js/core/backup.js',
  '/assets/js/core/offline.js',
  '/assets/js/modules/notes.js',
  '/assets/js/modules/editor.js',
  '/assets/js/modules/tasks.js',
  '/assets/js/modules/reminders.js',
  '/assets/js/modules/habits.js',
  '/assets/js/modules/board.js',
  '/assets/js/modules/ai.js',
  '/assets/js/modules/recovery.js',
  '/assets/js/modules/settings.js',
];

export async function requestPersistentStorage() {
  if (!navigator.storage || typeof navigator.storage.persist !== 'function') {
    await setSetting('storagePersisted', false).catch(() => {});
    return { supported: false, persisted: false };
  }
  try {
    const already = typeof navigator.storage.persisted === 'function'
      ? await navigator.storage.persisted()
      : false;
    if (already) {
      await setSetting('storagePersisted', true).catch(() => {});
      return { supported: true, persisted: true };
    }
    const granted = await navigator.storage.persist();
    const persisted = Boolean(granted);
    await setSetting('storagePersisted', persisted).catch(() => {});
    return { supported: true, persisted };
  } catch {
    return { supported: true, persisted: false };
  }
}

export function isIosSafariBrowser() {
  const ua = navigator.userAgent || '';
  const isIos = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  return !isStandalone;
}

export async function getStorageQuotaStatus() {
  if (!navigator.storage || typeof navigator.storage.estimate !== 'function') {
    return { supported: false, usage: 0, quota: 0, pct: 0, lowSpace: false };
  }
  try {
    const est = await navigator.storage.estimate();
    const usage = Number(est.usage || 0);
    const quota = Number(est.quota || 0);
    const pct = quota > 0 ? Math.min(100, Math.round((usage / quota) * 100)) : 0;
    return {
      supported: true,
      usage,
      quota,
      pct,
      lowSpace: pct >= 80,
    };
  } catch {
    return { supported: false, usage: 0, quota: 0, pct: 0, lowSpace: false };
  }
}

export function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Safe cleanup: removes only optional model/media caches, NEVER IndexedDB user notes/vaults.
 */
export async function cleanupNonUserCaches() {
  if (typeof caches === 'undefined') return { deleted: [] };
  const keys = await caches.keys();
  const deleted = [];
  for (const key of keys) {
    if (key.startsWith('veilnote-models') || key.startsWith('veilnote-media-temp')) {
      await caches.delete(key);
      deleted.push(key);
    }
  }
  return { deleted };
}

export async function runOfflineReadinessAudit(urls = CRITICAL_OFFLINE_URLS) {
  const checks = [];
  let swActive = false;
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      swActive = Boolean(reg && (reg.active || navigator.serviceWorker.controller));
    } catch {
      swActive = false;
    }
  }
  checks.push({
    id: 'sw',
    label: 'Offline service worker',
    ok: swActive,
    detail: swActive ? 'Active and ready' : 'Not active yet (reload once online)',
    fixable: false,
  });

  let idbOk = false;
  try {
    await idbGetAll('settings');
    idbOk = true;
  } catch {
    idbOk = false;
  }
  checks.push({
    id: 'idb',
    label: 'Local database (IndexedDB)',
    ok: idbOk,
    detail: idbOk ? 'Accessible' : 'Database unavailable',
    fixable: false,
  });

  const persist = await requestPersistentStorage();
  checks.push({
    id: 'persist',
    label: 'Persistent storage protection',
    ok: persist.persisted,
    detail: persist.persisted ? 'Protected from eviction' : 'Best-effort (install app for stronger protection)',
    fixable: false,
  });

  const missingUrls = [];
  if (typeof caches !== 'undefined') {
    for (const url of urls) {
      const hit = await caches.match(url);
      if (!hit) missingUrls.push(url);
    }
  } else {
    missingUrls.push(...urls);
  }

  checks.push({
    id: 'assets',
    label: 'App shell, fonts & offline modules',
    ok: missingUrls.length === 0,
    detail: missingUrls.length === 0
      ? `All ${urls.length} required files cached`
      : `${missingUrls.length} of ${urls.length} files missing from cache`,
    fixable: missingUrls.length > 0,
  });

  const quota = await getStorageQuotaStatus();
  checks.push({
    id: 'quota',
    label: 'Device storage headroom',
    ok: !quota.lowSpace,
    detail: quota.supported
      ? `${formatBytes(quota.usage)} used of ${formatBytes(quota.quota)} (${quota.pct}%)`
      : 'Quota estimate unavailable',
    fixable: false,
  });

  return {
    ready: swActive && idbOk && missingUrls.length === 0,
    checks,
    missingUrls,
    quota,
  };
}

export async function fixOfflineReadiness(missingUrls = CRITICAL_OFFLINE_URLS, onProgress = () => {}) {
  if (typeof caches === 'undefined') {
    throw new Error('Cache Storage is unavailable in this browser.');
  }
  const keys = await caches.keys();
  const shellCacheName = keys.find((k) => k.startsWith('veilnote-v')) || 'veilnote-v32';
  const cache = await caches.open(shellCacheName);

  let done = 0;
  const total = missingUrls.length;
  const failed = [];

  for (const url of missingUrls) {
    try {
      const res = await fetch(url, { cache: 'reload' });
      if (res.ok) {
        await cache.put(url, res);
      } else {
        failed.push(url);
      }
    } catch {
      failed.push(url);
    }
    done++;
    onProgress(done, total, url);
  }

  return { ok: failed.length === 0, cached: done - failed.length, failed };
}

export function getConnectionChipState({ online = navigator.onLine, syncing = false, paused = false, pendingCount = 0 } = {}) {
  if (!online) return 'Offline';
  if (paused) return 'Sync paused';
  if (syncing) return 'Syncing';
  if (pendingCount > 0) return 'Syncing';
  return 'Online';
}
