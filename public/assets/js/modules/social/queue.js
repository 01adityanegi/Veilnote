/**
 * Veilnote Social Offline Queue & Cache Helper
 * Uses idempotency keys and exponential backoff for social mutations.
 */

import { idbGet, idbPut, idbGetAll, idbDelete, uuid } from '../../core/idb.js';
import { apiFetch, getCurrentUser } from '../../core/auth.js';

export async function getSocialCache(key, fallback = null) {
  const rec = await idbGet('social_cache', key);
  if (!rec) return { data: fallback, updatedAt: null };
  return { data: rec.data ?? fallback, updatedAt: rec.updatedAt || null };
}

export async function setSocialCache(key, data) {
  const updatedAt = new Date().toISOString();
  await idbPut('social_cache', { key, data, updatedAt });
  return updatedAt;
}

export function formatUpdatedAgo(isoStr) {
  if (!isoStr) return 'Cached locally';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000));
  if (diffSec < 60) return 'Updated just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Updated ${hrs}h ago`;
  return `Updated ${Math.floor(hrs / 24)}d ago`;
}

export async function enqueueSocialAction(url, method, payload = {}) {
  const item = {
    id: uuid(),
    url,
    method,
    payload: { ...payload, idempotency_key: payload.idempotency_key || uuid() },
    attempts: 0,
    nextRetryAt: Date.now(),
    createdAt: new Date().toISOString(),
    status: 'pending',
  };
  await idbPut('social_queue', item);
  return item;
}

export async function listPendingSocialActions() {
  return idbGetAll('social_queue');
}

export async function flushSocialQueue() {
  const user = getCurrentUser();
  if (!user || user.localOnly || !navigator.onLine) return { flushed: 0 };

  const items = await idbGetAll('social_queue');
  const now = Date.now();
  let flushed = 0;

  for (const item of items) {
    if (item.nextRetryAt > now) continue;
    try {
      await apiFetch(item.url, {
        method: item.method,
        body: JSON.stringify(item.payload),
      });
      await idbDelete('social_queue', item.id);
      flushed++;
    } catch (err) {
      if (err.status && err.status >= 400 && err.status < 500 && err.status !== 429) {
        // Permanent client error: drop from queue
        await idbDelete('social_queue', item.id);
      } else {
        item.attempts = (item.attempts || 0) + 1;
        const backoffMs = Math.min(300000, 2000 * Math.pow(2, item.attempts));
        item.nextRetryAt = Date.now() + backoffMs;
        await idbPut('social_queue', item);
      }
    }
  }
  return { flushed };
}
