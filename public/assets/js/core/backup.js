/**
 * Veilnote Zero-Dependency ZIP & JSON Backup Engine
 * Vault items are always exported encrypted and labeled { encrypted: true }.
 */

import {
  idbGetAll,
  idbPut,
  guardedClearUserStore,
  createPreUpgradeSnapshot,
  getSetting,
} from './idb.js';
import { enqueueChange } from './sync.js';

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Build an uncompressed (STORE method 0) ZIP archive from [{ name, data: Uint8Array|string }]
 */
export function buildZipBytes(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(String(entry.name || 'file.bin'));
    const dataBytes = entry.data instanceof Uint8Array
      ? entry.data
      : enc.encode(typeof entry.data === 'string' ? entry.data : JSON.stringify(entry.data));
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + name)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, dataBytes);

    // Central directory header (46 bytes + name)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralParts.push(ch);
    offset += lh.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const ch of centralParts) centralSize += ch.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

/**
 * Parse STORE-mode ZIP bytes into a map of filename -> Uint8Array
 */
export function parseZipBytes(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  const files = {};
  let pos = 0;

  while (pos + 30 <= bytes.length) {
    const sig = view.getUint32(pos, true);
    if (sig !== 0x04034b50) break;
    const compMethod = view.getUint16(pos + 8, true);
    if (compMethod !== 0) {
      throw new Error('Only uncompressed Veilnote ZIP backups are supported.');
    }
    const compSize = view.getUint32(pos + 18, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const nameStart = pos + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = dec.decode(bytes.subarray(nameStart, nameStart + nameLen));
    files[name] = bytes.subarray(dataStart, dataStart + compSize);
    pos = dataStart + compSize;
  }
  return files;
}

export async function collectExportPayload() {
  const [notes, tasks, reminders, habits, boards, vaults, settings, dictionary, snippets] = await Promise.all([
    idbGetAll('notes'),
    idbGetAll('tasks'),
    idbGetAll('reminders'),
    idbGetAll('habits'),
    idbGetAll('boards'),
    idbGetAll('vaults'),
    idbGetAll('settings'),
    idbGetAll('voice_dictionary'),
    idbGetAll('voice_snippets'),
  ]);

  const safeNotes = notes.map((n) => (n.vault_id ? { ...n, encrypted: true } : n));
  const safeVaults = vaults.map((v) => ({ ...v, encrypted: true }));

  return {
    schema: 'veilnote-backup-v3',
    exported_at: new Date().toISOString(),
    vault_notice: 'Vault records and vault notes remain encrypted with your keyword.',
    data: {
      notes: safeNotes,
      tasks,
      reminders,
      habits,
      boards,
      vaults: safeVaults,
      settings,
      voice_dictionary: dictionary,
      voice_snippets: snippets,
    },
  };
}

export async function createBackupDownload(format = 'zip') {
  const payload = await collectExportPayload();
  const jsonText = JSON.stringify(payload, null, 2);
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === 'json') {
    return {
      filename: `veilnote-backup-${stamp}.json`,
      blob: new Blob([jsonText], { type: 'application/json' }),
      payload,
    };
  }

  const readme = [
    'Veilnote Encrypted Backup Archive',
    `Exported: ${payload.exported_at}`,
    'Vault items are stored encrypted and can only be opened with your keyword or recovery code.',
  ].join('\n');

  const zipBytes = buildZipBytes([
    { name: 'veilnote-backup.json', data: jsonText },
    { name: 'README.txt', data: readme },
  ]);

  return {
    filename: `veilnote-backup-${stamp}.zip`,
    blob: new Blob([zipBytes], { type: 'application/zip' }),
    payload,
  };
}

export async function parseBackupFile(fileOrBuffer, filename = '') {
  const lower = String(filename || fileOrBuffer?.name || '').toLowerCase();
  const buffer = fileOrBuffer instanceof ArrayBuffer
    ? fileOrBuffer
    : fileOrBuffer instanceof Uint8Array
      ? fileOrBuffer.buffer
      : await fileOrBuffer.arrayBuffer();

  const bytes = new Uint8Array(buffer);
  const isZip = lower.endsWith('.zip') || (bytes[0] === 0x50 && bytes[1] === 0x4b);

  let jsonText = '';
  if (isZip) {
    const files = parseZipBytes(bytes);
    const jsonBytes = files['veilnote-backup.json'] || Object.values(files).find((_, i) => Object.keys(files)[i].endsWith('.json'));
    if (!jsonBytes) throw new Error('No backup JSON found inside ZIP archive.');
    jsonText = new TextDecoder().decode(jsonBytes);
  } else {
    jsonText = new TextDecoder().decode(bytes);
  }

  const parsed = JSON.parse(jsonText);
  const data = parsed?.data || parsed;
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid backup format.');
  }

  const counts = {
    notes: Array.isArray(data.notes) ? data.notes.length : 0,
    tasks: Array.isArray(data.tasks) ? data.tasks.length : 0,
    reminders: Array.isArray(data.reminders) ? data.reminders.length : 0,
    habits: Array.isArray(data.habits) ? data.habits.length : 0,
    boards: Array.isArray(data.boards) ? data.boards.length : 0,
    vaults: Array.isArray(data.vaults) ? data.vaults.length : 0,
  };

  return { parsed, data, counts };
}

export async function importBackupData(data, mode = 'merge') {
  if (mode === 'replace') {
    await createPreUpgradeSnapshot('pre-import-replace');
    await Promise.all([
      guardedClearUserStore('notes', { confirmed: true, reason: 'backup-replace' }),
      guardedClearUserStore('tasks', { confirmed: true, reason: 'backup-replace' }),
      guardedClearUserStore('reminders', { confirmed: true, reason: 'backup-replace' }),
      guardedClearUserStore('habits', { confirmed: true, reason: 'backup-replace' }),
      guardedClearUserStore('boards', { confirmed: true, reason: 'backup-replace' }),
      guardedClearUserStore('vaults', { confirmed: true, reason: 'backup-replace' }),
    ]);
  }

  const stores = [
    ['notes', 'note'],
    ['tasks', 'task'],
    ['reminders', 'reminder'],
    ['habits', 'habit'],
    ['boards', 'board'],
    ['vaults', 'vault'],
  ];

  let restored = 0;
  for (const [storeName, entityType] of stores) {
    const items = Array.isArray(data[storeName]) ? data[storeName] : [];
    for (const item of items) {
      if (!item || !item.id) continue;
      await idbPut(storeName, item);
      await enqueueChange(entityType, item.id, 'update', item);
      restored++;
    }
  }

  for (const dictItem of Array.isArray(data.voice_dictionary) ? data.voice_dictionary : []) {
    if (dictItem?.term) await idbPut('voice_dictionary', dictItem);
  }
  for (const snip of Array.isArray(data.voice_snippets) ? data.voice_snippets : []) {
    if (snip?.id) await idbPut('voice_snippets', snip);
  }

  const lastSync = await getSetting('lastSyncAt', null);
  return { ok: true, restored, mode, lastSync };
}
