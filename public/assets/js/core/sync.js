/**
 * Veilnote Offline-First Sync Queue & LWW Conflict History
 */

import { idbGetAll, idbPut, idbDelete, getSetting, setSetting, uuid } from './idb.js';
import { apiFetch, getCurrentUser } from './auth.js';

let isSyncing = false;
const listeners = new Set();

export function onSyncStateChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notifySyncState(state, detail = '') {
  for (const fn of listeners) {
    try {
      fn(state, detail);
    } catch {
      // Ignore listener errors
    }
  }
}

export async function enqueueChange(entityType, entityId, action, payload) {
  await idbPut('sync_queue', {
    entity_type: entityType,
    entity_id: entityId,
    action,
    payload,
    queued_at: new Date().toISOString(),
  });

  if ('serviceWorker' in navigator && 'SyncManager' in window) {
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.sync.register('veilnote-sync');
    } catch {
      // Background Sync not permitted or unavailable; foreground flush handles it
    }
  }

  if (navigator.onLine && getCurrentUser()) {
    flushSyncQueue();
  } else {
    notifySyncState(navigator.onLine ? 'pending' : 'offline');
  }
}

export async function flushSyncQueue() {
  if (isSyncing) return { ok: false, reason: 'busy' };
  if (!navigator.onLine) {
    notifySyncState('offline');
    return { ok: false, reason: 'offline' };
  }
  const user = getCurrentUser();
  if (!user) {
    notifySyncState('local');
    return { ok: false, reason: 'unauthenticated' };
  }
  if (user.localOnly) {
    notifySyncState('local');
    return { ok: true, localOnly: true, reason: 'local_mode' };
  }

  isSyncing = true;
  notifySyncState('syncing');

  try {
    const queue = await idbGetAll('sync_queue');
    const since = await getSetting('lastSyncAt', null);

    const res = await apiFetch('/api/sync', {
      method: 'POST',
      body: JSON.stringify({
        changes: queue,
        since,
      }),
    });

    // Clear flushed queue items
    for (const item of queue) {
      if (item.queueId !== undefined) {
        await idbDelete('sync_queue', item.queueId);
      }
    }

    // Record LWW conflicts and apply winning server copy
    for (const conflict of res.conflicts || []) {
      await idbPut('conflict_history', {
        id: uuid(),
        entity_type: conflict.entity_type,
        entity_id: conflict.entity_id,
        winner: conflict.winner,
        loser: conflict.loser,
        detected_at: new Date().toISOString(),
      });
      if (conflict.entity_type === 'note' && conflict.winner) {
        await idbPut('notes', conflict.winner);
      }
    }

    // Apply remote changes for all entity types so two devices stay in sync
    for (const remoteNote of res.remote_changes?.notes || []) {
      await idbPut('notes', remoteNote);
    }
    for (const remoteTask of res.remote_changes?.tasks || []) {
      await idbPut('tasks', remoteTask);
    }
    for (const remoteRem of res.remote_changes?.reminders || []) {
      await idbPut('reminders', remoteRem);
    }
    for (const remoteHabit of res.remote_changes?.habits || []) {
      await idbPut('habits', remoteHabit);
    }
    for (const remoteBoard of res.remote_changes?.boards || []) {
      await idbPut('boards', remoteBoard);
    }

    // Purge local notes deleted > 30 days ago
    const cutoff = Date.now() - 30 * 86400 * 1000;
    const localNotes = await idbGetAll('notes');
    for (const n of localNotes) {
      if (n.deleted_at && new Date(n.deleted_at).getTime() < cutoff) {
        await idbDelete('notes', n.id);
      }
    }

    if (res.server_time) {
      await setSetting('lastSyncAt', res.server_time);
    }

    notifySyncState('synced', res.server_time || new Date().toISOString());
    return {
      ok: true,
      conflicts: (res.conflicts || []).length,
      pulled: (res.remote_changes?.notes || []).length,
    };
  } catch (err) {
    if (err?.code === 'NON_JSON' || err?.status === 404) {
      notifySyncState('local');
      return { ok: true, localOnly: true, reason: 'static_host' };
    }
    notifySyncState(navigator.onLine ? 'error' : 'offline', err.message);
    return { ok: false, reason: err.message };
  } finally {
    isSyncing = false;
  }
}

export async function getSyncOverview() {
  const [queue, conflicts, lastSyncAt] = await Promise.all([
    idbGetAll('sync_queue'),
    idbGetAll('conflict_history'),
    getSetting('lastSyncAt', null),
  ]);
  return {
    pendingCount: queue.length,
    conflictCount: conflicts.length,
    conflicts: conflicts.sort((a, b) => new Date(b.detected_at) - new Date(a.detected_at)),
    lastSyncAt,
  };
}
