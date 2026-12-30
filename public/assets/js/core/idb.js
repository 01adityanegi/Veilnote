/**
 * Veilnote IndexedDB Wrapper (Local Source of Truth)
 */

const DB_NAME = 'veilnote_db';
const DB_VERSION = 6;

const USER_DATA_STORES = [
  'notes',
  'tasks',
  'reminders',
  'habits',
  'habit_logs',
  'vaults',
  'boards',
  'board_palettes',
  'settings',
  'drafts',
  'callbreak_games',
];

const STORES = [
  { name: 'notes', keyPath: 'id' },
  { name: 'tasks', keyPath: 'id' },
  { name: 'reminders', keyPath: 'id' },
  { name: 'habits', keyPath: 'id' },
  { name: 'habit_logs', keyPath: 'id' },
  { name: 'vaults', keyPath: 'id' },
  { name: 'boards', keyPath: 'id' },
  { name: 'board_palettes', keyPath: 'id' },
  { name: 'sync_queue', keyPath: 'queueId', autoIncrement: true },
  { name: 'conflict_history', keyPath: 'id' },
  { name: 'settings', keyPath: 'key' },
  { name: 'offline_auth', keyPath: 'email' },
  { name: 'social_cache', keyPath: 'key' },
  { name: 'social_queue', keyPath: 'id' },
  // v4 additive stores
  { name: 'pre_upgrade_snapshots', keyPath: 'id' },
  { name: 'voice_dictionary', keyPath: 'id' },
  { name: 'voice_snippets', keyPath: 'id' },
  { name: 'local_passcode', keyPath: 'user_id' },
  // v5 additive stores: unsaved-draft buffer
  { name: 'drafts', keyPath: 'id' },
  // v6 additive stores: Call Break scorecard games
  { name: 'callbreak_games', keyPath: 'id' },
];

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) {
        if (!db.objectStoreNames.contains(s.name)) {
          db.createObjectStore(s.name, {
            keyPath: s.keyPath,
            autoIncrement: Boolean(s.autoIncrement),
          });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function idbGetAll(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet(storeName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPut(storeName, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).put(value);
    req.onsuccess = () => resolve(value);
    req.onerror = () => reject(req.error);
  });
}

export async function idbDelete(storeName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export async function idbClear(storeName) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSetting(key, fallback = null) {
  const row = await idbGet('settings', key);
  return row ? row.value : fallback;
}

export async function setSetting(key, value) {
  return idbPut('settings', { key, value });
}

export function uuid() {
  if (crypto && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const SNAPSHOT_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export async function createPreUpgradeSnapshot(reason = 'v4-upgrade') {
  const data = {};
  for (const store of USER_DATA_STORES) {
    data[store] = await idbGetAll(store);
  }
  const snap = {
    id: uuid(),
    reason,
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + SNAPSHOT_RETENTION_MS).toISOString(),
    data,
  };
  await idbPut('pre_upgrade_snapshots', snap);

  // Prune snapshots older than 30 days
  const all = await idbGetAll('pre_upgrade_snapshots');
  const now = Date.now();
  for (const s of all) {
    if (s.expires_at && new Date(s.expires_at).getTime() < now) {
      await idbDelete('pre_upgrade_snapshots', s.id);
    }
  }
  return snap;
}

export async function ensurePreUpgradeSnapshot() {
  const existing = await idbGetAll('pre_upgrade_snapshots');
  if (existing.some((s) => s.reason === 'v6-upgrade')) return null;
  return createPreUpgradeSnapshot('v6-upgrade');
}

/**
 * Guarded delete for user data: takes a 30-day safety snapshot before deleting,
 * and blocks unconfirmed automatic deletions of user data.
 */
export async function guardedDeleteUserRecord(storeName, key, { confirmed = false, reason = 'user-delete' } = {}) {
  if (USER_DATA_STORES.includes(storeName) && !confirmed) {
    throw new Error(`Blocked unconfirmed delete on ${storeName} (${reason})`);
  }
  if (USER_DATA_STORES.includes(storeName) && storeName !== 'drafts' && storeName !== 'settings') {
    await createPreUpgradeSnapshot(`pre-delete-${storeName}-${reason}`).catch(() => {});
  }
  return idbDelete(storeName, key);
}

/**
 * Guarded store clear: requires explicit confirmation and takes a 30-day safety snapshot.
 */
export async function guardedClearUserStore(storeName, { confirmed = false, reason = 'explicit-clear' } = {}) {
  if (!confirmed) {
    throw new Error(`Blocked unconfirmed clear on ${storeName} (${reason})`);
  }
  await createPreUpgradeSnapshot(`pre-clear-${storeName}-${reason}`).catch(() => {});
  return idbClear(storeName);
}

/**
 * Filter records belonging to the active user namespace (preserving legacy unowned records).
 */
export function belongsToUserNamespace(record, activeUserId) {
  if (!record) return false;
  if (!activeUserId) return !record.owner_user_id;
  return !record.owner_user_id || record.owner_user_id === activeUserId;
}

export async function listPreUpgradeSnapshots() {
  const all = await idbGetAll('pre_upgrade_snapshots');
  return all.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

export async function restorePreUpgradeSnapshot(snapshotId) {
  const snap = await idbGet('pre_upgrade_snapshots', snapshotId);
  if (!snap || !snap.data) throw new Error('Snapshot not found');
  for (const store of USER_DATA_STORES) {
    const rows = Array.isArray(snap.data[store]) ? snap.data[store] : [];
    for (const row of rows) {
      await idbPut(store, row);
    }
  }
  return snap;
}
