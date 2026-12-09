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
