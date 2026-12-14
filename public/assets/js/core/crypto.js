/**
 * Veilnote Client-Side Web Crypto Engine (PBKDF2-SHA256 + AES-GCM-256)
 */

export const VAULT_KDF_ITERATIONS = 600000;
export const VERIFIER_CONSTANT = 'VEILNOTE_VAULT_VERIFIER_V1';

export function randomHex(byteLen = 16) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToB64(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function deriveVaultKey(keyword, saltHex, iterations = VAULT_KDF_ITERATIONS) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(keyword),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptText(key, plaintext) {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const enc = new TextEncoder();
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(String(plaintext ?? ''))
  );
  return `${bytesToB64(iv)}:${bytesToB64(new Uint8Array(cipherBuf))}`;
}

export async function decryptText(key, packed) {
  if (!packed || !packed.includes(':')) {
    throw new Error('Invalid ciphertext');
  }
  const [ivB64, cipherB64] = packed.split(':', 2);
  const iv = b64ToBytes(ivB64);
  const cipher = b64ToBytes(cipherB64);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    cipher
  );
  return new TextDecoder().decode(plainBuf);
}

export function generateRecoveryCode() {
  const raw = randomHex(12).toUpperCase();
  return raw.match(/.{1,4}/g).join('-');
}

function normalizeRecoveryCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function deriveExtractableVaultKey(keyword, saltHex, iterations = VAULT_KDF_ITERATIONS) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(keyword),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

export async function wrapVaultKeyWithCode(vaultKey, recoveryCode, iterations = VAULT_KDF_ITERATIONS) {
  const normalized = normalizeRecoveryCode(recoveryCode);
  if (normalized.length < 16) {
    throw new Error('Recovery code is too short.');
  }
  const rawBytes = new Uint8Array(await crypto.subtle.exportKey('raw', vaultKey));
  const saltHex = randomHex(16);
  const wrapKey = await deriveVaultKey(normalized, saltHex, iterations);
  const ct = await encryptText(wrapKey, bytesToB64(rawBytes));
  rawBytes.fill(0);
  return JSON.stringify({ v: 1, salt: saltHex, iter: iterations, ct });
}

export async function unwrapVaultKeyWithCode(wrappedJson, recoveryCode) {
  const parsed = typeof wrappedJson === 'string' ? JSON.parse(wrappedJson) : wrappedJson;
  if (!parsed || !parsed.salt || !parsed.ct) {
    throw new Error('Invalid wrapped recovery key.');
  }
  const normalized = normalizeRecoveryCode(recoveryCode);
  const iter = Number(parsed.iter) || VAULT_KDF_ITERATIONS;
  const wrapKey = await deriveVaultKey(normalized, parsed.salt, iter);
  const rawB64 = await decryptText(wrapKey, parsed.ct);
  const rawBytes = b64ToBytes(rawB64);
  const imported = await crypto.subtle.importKey(
    'raw',
    rawBytes,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  rawBytes.fill(0);
  return imported;
}

export async function sha256Hex(text) {
  const enc = new TextEncoder();
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(String(text || '')));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
