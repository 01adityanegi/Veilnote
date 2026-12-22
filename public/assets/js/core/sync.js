/**
 * Veilnote Offline-First Sync Queue & LWW Conflict History
 */

import { idbGetAll, idbPut, idbDelete, getSetting, setSetting, uuid } from './idb.js';
import { apiFetch, getCurrentUser } from './auth.js';

let isSyncing = false;
let retryAttempt = 0;
let retryTimer = null;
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

export async function flushSyncQueue({ fullPull = false } = {}) {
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
  clearTimeout(retryTimer);
  notifySyncState('syncing');

  try {
    const queue = await idbGetAll('sync_queue');
    const since = fullPull ? null : await getSetting('lastSyncAt', null);

    const res = await apiFetch('/api/sync', {
      method: 'POST',
      body: JSON.stringify({
        changes: queue,
        since,
      }),
    });

    if (!res || res.ok !== true || typeof res.remote_changes !== 'object') {
      throw new Error('Invalid sync response from server');
    }

    // Clear flushed queue items only after confirmed server acceptance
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

    const remoteNotes = Array.isArray(res.remote_changes?.notes) ? res.remote_changes.notes : [];
    const localNotesBefore = await idbGetAll('notes');
    const localActiveCount = localNotesBefore.filter((n) => !n.deleted_at).length;

    // Empty-server safety check: if full pull returns 0 notes while local has active notes, log anomaly & keep local
    if (!since && remoteNotes.length === 0 && localActiveCount > 0) {
      await setSetting('lastSyncAnomaly', {
        at: new Date().toISOString(),
        reason: 'empty_server_response_with_local_notes',
        localActiveCount,
      });
    } else {
      // Strictly MERGE remote changes by id; never replace or delete local notes on missing items
      for (const remoteNote of remoteNotes) {
        if (remoteNote && remoteNote.id) {
          await idbPut('notes', remoteNote);
        }
      }
      if (localActiveCount === 0 && remoteNotes.some((n) => !n.deleted_at)) {
        await setSetting('recoveryNoticePending', true);
        await setSetting('localDataMissingRestored', {
          at: new Date().toISOString(),
          restoredCount: remoteNotes.filter((n) => !n.deleted_at).length,
        });
      }
    }

    for (const remoteVault of res.remote_changes?.vaults || []) {
      if (remoteVault && remoteVault.id) await idbPut('vaults', remoteVault);
    }
    for (const remoteTask of res.remote_changes?.tasks || []) {
      if (remoteTask && remoteTask.id) await idbPut('tasks', remoteTask);
    }
    for (const remoteRem of res.remote_changes?.reminders || []) {
      if (remoteRem && remoteRem.id) await idbPut('reminders', remoteRem);
    }
    for (const remoteHabit of res.remote_changes?.habits || []) {
      if (remoteHabit && remoteHabit.id) await idbPut('habits', remoteHabit);
    }
    for (const remoteBoard of res.remote_changes?.boards || []) {
      if (remoteBoard && remoteBoard.id) await idbPut('boards', remoteBoard);
    }

    if (res.server_time) {
      await setSetting('lastSyncAt', res.server_time);
    }

    retryAttempt = 0;
    notifySyncState('synced', res.server_time || new Date().toISOString());
    return {
      ok: true,
      conflicts: (res.conflicts || []).length,
      pulled: remoteNotes.length,
    };
  } catch (err) {
    if (err?.code === 'NON_JSON' || err?.status === 404) {
      notifySyncState('local');
      return { ok: true, localOnly: true, reason: 'static_host' };
    }
    // Keep sync_queue intact and schedule exponential backoff retry
    if (navigator.onLine && err?.status !== 401) {
      const delayMs = Math.min(60000, 2000 * (2 ** retryAttempt));
      retryAttempt = Math.min(retryAttempt + 1, 5);
      retryTimer = setTimeout(() => {
        flushSyncQueue().catch(() => {});
      }, delayMs);
    }
    notifySyncState(navigator.onLine ? 'error' : 'offline', err.message);
    return { ok: false, reason: err.message };
  } finally {
    isSyncing = false;
  }
}

export async function verifySyncIntegrity() {
  const user = getCurrentUser();
  if (!user || user.localOnly || !navigator.onLine) {
    return { ok: false, reason: 'offline_or_local' };
  }
  const [localNotes, localVaults, remote] = await Promise.all([
    idbGetAll('notes'),
    idbGetAll('vaults'),
    apiFetch('/api/recovery/summary'),
  ]);
  const localActiveNotes = localNotes.filter((n) => !n.deleted_at).length;
  const serverActiveNotes = Number(remote?.counts?.notes || 0);
  const serverVaults = Number(remote?.counts?.vaults || 0);
  const diff = localActiveNotes !== serverActiveNotes || localVaults.length !== serverVaults;
  return {
    ok: !diff,
    localActiveNotes,
    serverActiveNotes,
    localVaults: localVaults.length,
    serverVaults,
    needsRepair: diff,
  };
}

export async function repairSyncState() {
  const [notes, vaults, existingQueue] = await Promise.all([
    idbGetAll('notes'),
    idbGetAll('vaults'),
    idbGetAll('sync_queue'),
  ]);
  const queuedIds = new Set(existingQueue.map((q) => `${q.entity_type}:${q.entity_id}`));
  for (const v of vaults) {
    if (v?.id && !queuedIds.has(`vault:${v.id}`)) {
      await idbPut('sync_queue', {
        entity_type: 'vault',
        entity_id: v.id,
        action: 'create',
        payload: v,
        queued_at: new Date().toISOString(),
      });
    }
  }
  for (const n of notes) {
    if (n?.id && !queuedIds.has(`note:${n.id}`)) {
      await idbPut('sync_queue', {
        entity_type: 'note',
        entity_id: n.id,
        action: 'update',
        payload: n,
        queued_at: new Date().toISOString(),
      });
    }
  }
  return flushSyncQueue({ fullPull: true });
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
