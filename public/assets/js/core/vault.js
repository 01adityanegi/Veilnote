/**
 * Veilnote In-Memory Keyword Vault Manager, Auto-Lock & Quick-Hide
 */

import { idbGetAll, idbPut, idbDelete, getSetting, uuid } from './idb.js';
import { enqueueChange } from './sync.js';
import {
  VAULT_KDF_ITERATIONS,
  VERIFIER_CONSTANT,
  randomHex,
  deriveVaultKey,
  deriveExtractableVaultKey,
  generateRecoveryCode,
  wrapVaultKeyWithCode,
  unwrapVaultKeyWithCode,
  encryptText,
  decryptText,
} from './crypto.js';

let activeVault = null; // { id, name, key, isDecoy }
let decryptedNotes = [];
let idleTimer = null;
const lockListeners = new Set();

export function onVaultLock(fn) {
  lockListeners.add(fn);
  return () => lockListeners.delete(fn);
}

export function isVaultUnlocked() {
  return activeVault !== null;
}

export function getActiveVaultInfo() {
  if (!activeVault) return null;
  return { id: activeVault.id, name: activeVault.name, isDecoy: activeVault.isDecoy };
}

export function getUnlockedVaultNotes() {
  return activeVault ? [...decryptedNotes] : [];
}

export async function listVaultRecords() {
  return idbGetAll('vaults');
}

export async function createVault(name, keyword, isDecoy = false) {
  const salt = randomHex(16);
  const key = await deriveVaultKey(keyword, salt, VAULT_KDF_ITERATIONS);
  const nameEnc = await encryptText(key, name);
  const verifier = await encryptText(key, VERIFIER_CONSTANT);
  const nowIso = new Date().toISOString();

  const vault = {
    id: uuid(),
    name_enc: nameEnc,
    keyword_salt: salt,
    keyword_verifier: verifier,
    kdf_params: { algo: 'PBKDF2', hash: 'SHA-256', iterations: VAULT_KDF_ITERATIONS },
    is_decoy: isDecoy ? 1 : 0,
    created_at: nowIso,
    updated_at: nowIso,
  };

  await idbPut('vaults', vault);
  await enqueueChange('vault', vault.id, 'create', vault);

  if (isDecoy) {
    const decoySamples = [
      { title: 'Dry Cleaning Ticket', body: '<p>Pick up navy coat on Thursday after 4 PM.</p>', tags: ['errands'] },
      { title: 'Book Club Notes', body: '<p>Next meeting at the library cafe. Bring chapter 3 questions.</p>', tags: ['reading'] },
    ];
    for (const s of decoySamples) {
      const note = {
        id: uuid(),
        vault_id: vault.id,
        title: null,
        body: null,
        title_enc: await encryptText(key, s.title),
        body_enc: await encryptText(key, s.body),
        tags: s.tags,
        pinned: 0,
        color: 'slate',
        archived: 0,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
        version: 1,
      };
      await idbPut('notes', note);
    }
  }

  return vault;
}

export async function tryUnlockByKeyword(candidate) {
  const text = (candidate || '').trim();
  if (!text) return false;

  const vaults = await idbGetAll('vaults');
  if (vaults.length === 0) return false;

  let matchedVault = null;
  let matchedKey = null;

  for (const v of vaults) {
    try {
      const iters = v.kdf_params?.iterations || VAULT_KDF_ITERATIONS;
      const key = await deriveVaultKey(text, v.keyword_salt, iters);
      const check = await decryptText(key, v.keyword_verifier);
      if (check === VERIFIER_CONSTANT && !matchedVault) {
        matchedVault = v;
        matchedKey = key;
      }
    } catch {
      // Wrong keyword for this vault; continue uniformly
    }
  }

  if (!matchedVault || !matchedKey) {
    return false;
  }

  const name = await decryptText(matchedKey, matchedVault.name_enc).catch(() => 'Space');
  activeVault = {
    id: matchedVault.id,
    name,
    key: matchedKey,
    isDecoy: Boolean(matchedVault.is_decoy),
  };

  await reloadUnlockedNotes();
  await resetIdleTimer();
  return true;
}

export async function reloadUnlockedNotes() {
  if (!activeVault) return [];
  const all = await idbGetAll('notes');
  const mine = all.filter((n) => n.vault_id === activeVault.id && !n.deleted_at);
  const out = [];
  for (const n of mine) {
    try {
      const title = n.title_enc ? await decryptText(activeVault.key, n.title_enc) : '';
      const body = n.body_enc ? await decryptText(activeVault.key, n.body_enc) : '';
      out.push({ ...n, title, body });
    } catch {
      // Skip corrupted ciphertext
    }
  }
  decryptedNotes = out;
  return out;
}

export async function saveVaultNote(plainNote) {
  if (!activeVault) throw new Error('No active space');
  const titleEnc = await encryptText(activeVault.key, plainNote.title || '');
  const bodyEnc = await encryptText(activeVault.key, plainNote.body || '');

  const cipherRecord = {
    ...plainNote,
    vault_id: activeVault.id,
    title: null,
    body: null,
    title_enc: titleEnc,
    body_enc: bodyEnc,
    updated_at: new Date().toISOString(),
  };

  await idbPut('notes', cipherRecord);
  await enqueueChange('note', cipherRecord.id, 'update', cipherRecord);
  await reloadUnlockedNotes();
  return cipherRecord;
}

export async function renameVault(vaultId, currentKeyword, newName) {
  const vaults = await idbGetAll('vaults');
  const v = vaults.find((x) => x.id === vaultId);
  if (!v) throw new Error('Not found');
  const key = await deriveVaultKey(currentKeyword, v.keyword_salt, v.kdf_params?.iterations || VAULT_KDF_ITERATIONS);
  const check = await decryptText(key, v.keyword_verifier);
  if (check !== VERIFIER_CONSTANT) throw new Error('Incorrect current keyword');
  v.name_enc = await encryptText(key, newName);
  v.updated_at = new Date().toISOString();
  await idbPut('vaults', v);
}

export async function changeVaultKeyword(vaultId, currentKeyword, newKeyword) {
  const vaults = await idbGetAll('vaults');
  const v = vaults.find((x) => x.id === vaultId);
  if (!v) throw new Error('Not found');
  const oldKey = await deriveVaultKey(currentKeyword, v.keyword_salt, v.kdf_params?.iterations || VAULT_KDF_ITERATIONS);
  const check = await decryptText(oldKey, v.keyword_verifier);
  if (check !== VERIFIER_CONSTANT) throw new Error('Incorrect current keyword');

  const plainName = await decryptText(oldKey, v.name_enc);
  const newSalt = randomHex(16);
  const newKey = await deriveVaultKey(newKeyword, newSalt, VAULT_KDF_ITERATIONS);

  // Re-encrypt all notes belonging to this vault
  const allNotes = await idbGetAll('notes');
  for (const n of allNotes) {
    if (n.vault_id === vaultId) {
      const t = n.title_enc ? await decryptText(oldKey, n.title_enc) : '';
      const b = n.body_enc ? await decryptText(oldKey, n.body_enc) : '';
      n.title_enc = await encryptText(newKey, t);
      n.body_enc = await encryptText(newKey, b);
      n.updated_at = new Date().toISOString();
      await idbPut('notes', n);
    }
  }

  v.keyword_salt = newSalt;
  v.name_enc = await encryptText(newKey, plainName);
  v.keyword_verifier = await encryptText(newKey, VERIFIER_CONSTANT);
  v.updated_at = new Date().toISOString();
  await idbPut('vaults', v);
}

export async function deleteVault(vaultId) {
  const allNotes = await idbGetAll('notes');
  for (const n of allNotes) {
    if (n.vault_id === vaultId) await idbDelete('notes', n.id);
  }
  await idbDelete('vaults', vaultId);
  if (activeVault?.id === vaultId) lockVault('deleted');
}

export async function moveNoteToVault(plainNote, password) {
  const vaults = await idbGetAll('vaults');
  if (vaults.length === 0) {
    throw new Error('Create a Safe Folder in Settings first.');
  }

  let targetVault = null;
  let targetKey = null;
  for (const v of vaults) {
    try {
      const iters = v.kdf_params?.iterations || VAULT_KDF_ITERATIONS;
      const key = await deriveVaultKey(password, v.keyword_salt, iters);
      const check = await decryptText(key, v.keyword_verifier);
      if (check === VERIFIER_CONSTANT) {
        targetVault = v;
        targetKey = key;
        break;
      }
    } catch {
      // Continue checking
    }
  }

  if (!targetVault || !targetKey) {
    throw new Error('Incorrect Safe Folder password.');
  }

  const cipherRecord = {
    ...plainNote,
    vault_id: targetVault.id,
    title: null,
    body: null,
    title_enc: await encryptText(targetKey, plainNote.title || ''),
    body_enc: await encryptText(targetKey, plainNote.body || ''),
    updated_at: new Date().toISOString(),
    version: (plainNote.version || 1) + 1,
  };
  await idbPut('notes', cipherRecord);
  await enqueueChange('note', cipherRecord.id, 'update', cipherRecord);
  if (activeVault && activeVault.id === targetVault.id) {
    await reloadUnlockedNotes();
  }
  return cipherRecord;
}

export async function moveNoteToActiveVault(plainNote) {
  if (!activeVault) throw new Error('Safe Folder is locked.');
  return saveVaultNote({
    ...plainNote,
    version: (plainNote.version || 1) + 1,
  });
}

export function lockVault(reason = 'manual') {
  if (!activeVault) return;
  activeVault = null;
  decryptedNotes = [];
  clearTimeout(idleTimer);
  idleTimer = null;
  for (const fn of lockListeners) {
    try {
      fn(reason);
    } catch {
      // Ignore
    }
  }
}

export async function resetIdleTimer() {
  clearTimeout(idleTimer);
  if (!activeVault) return;
  const secs = Number(await getSetting('autoLockSeconds', 120));
  if (secs > 0) {
    idleTimer = setTimeout(() => lockVault('idle'), secs * 1000);
  }
}

export function initVaultSecurityListeners() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && activeVault) {
      lockVault('visibility');
    }
  });

  // Two-finger tap quick-hide
  document.addEventListener('touchstart', (e) => {
    if (activeVault && e.touches.length === 2) {
      getSetting('quickHideEnabled', true).then((enabled) => {
        if (enabled) lockVault('two-finger-tap');
      });
    }
  }, { passive: true });

  // Device shake quick-hide
  let lastShake = 0;
  window.addEventListener('devicemotion', (e) => {
    if (!activeVault) return;
    const acc = e.accelerationIncludingGravity;
    if (!acc) return;
    const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
    const now = Date.now();
    if (mag > 26 && now - lastShake > 1000) {
      lastShake = now;
      getSetting('quickHideEnabled', true).then((enabled) => {
        if (enabled) lockVault('shake');
      });
    }
  });

  ['pointerdown', 'keydown'].forEach((evt) => {
    document.addEventListener(evt, () => {
      if (activeVault) resetIdleTimer();
    }, { passive: true });
  });
}

export async function generateVaultRecoveryCode(keyword) {
  if (!activeVault) {
    throw new Error('Unlock your Safe Folder first.');
  }
  const vaults = await idbGetAll('vaults');
  const v = vaults.find((item) => item.id === activeVault.id);
  if (!v) throw new Error('Safe Folder record not found.');

  const iterations = v.kdf_params?.iterations || VAULT_KDF_ITERATIONS;
  const extractableKey = await deriveExtractableVaultKey(keyword, v.keyword_salt, iterations);
  const check = await decryptText(extractableKey, v.keyword_verifier);
  if (check !== VERIFIER_CONSTANT) {
    throw new Error('Keyword did not match.');
  }

  const recoveryCode = generateRecoveryCode();
  const wrappedKeyEnc = await wrapVaultKeyWithCode(extractableKey, recoveryCode, iterations);
  return {
    vaultId: v.id,
    recoveryCode,
    wrappedKeyEnc,
    keyVersion: Date.now(),
  };
}

export async function tryUnlockByRecoveryCode(recoveryCode, wrappedEntries = []) {
  const code = String(recoveryCode || '').trim();
  if (!code || !Array.isArray(wrappedEntries) || wrappedEntries.length === 0) {
    return false;
  }
  const vaults = await idbGetAll('vaults');
  for (const entry of wrappedEntries) {
    const v = vaults.find((item) => item.id === entry.vault_id);
    if (!v || !entry.wrapped_key_enc) continue;
    try {
      const key = await unwrapVaultKeyWithCode(entry.wrapped_key_enc, code);
      const check = await decryptText(key, v.keyword_verifier);
      if (check === VERIFIER_CONSTANT) {
        const name = await decryptText(key, v.name_enc);
        activeVault = {
          id: v.id,
          name,
          key,
          isDecoy: Boolean(v.is_decoy),
        };
        await reloadUnlockedNotes();
        resetIdleTimer();
        return true;
      }
    } catch {
      // Try next entry
    }
  }
  return false;
}
