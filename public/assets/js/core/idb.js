/**
 * Veilnote IndexedDB Wrapper (Local Source of Truth)
 */

const DB_NAME = 'veilnote_db';
const DB_VERSION = 3;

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
