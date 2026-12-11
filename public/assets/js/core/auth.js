/**
 * Veilnote Auth Client, Offline PBKDF2 Verifier & Password Strength Helper
 */

import { idbGet, idbPut, getSetting, setSetting, uuid } from './idb.js';

const OFFLINE_PBKDF2_ITERS = 600000;

let csrfToken = '';
let currentUser = null;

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

async function deriveOfflineVerifier(password, saltBytes) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: OFFLINE_PBKDF2_ITERS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return new Uint8Array(bits);
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function storeOfflineVerifier(email, password, user) {
  if (!crypto?.subtle) return;
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const verifier = await deriveOfflineVerifier(password, salt);
  await idbPut('offline_auth', {
    email: email.toLowerCase(),
    saltB64: bytesToB64(salt),
    verifierB64: bytesToB64(verifier),
    iterations: OFFLINE_PBKDF2_ITERS,
    user,
    updatedAt: new Date().toISOString(),
  });
}

async function verifyOfflineLogin(email, password) {
  const record = await idbGet('offline_auth', email.toLowerCase());
  if (!record || !record.saltB64 || !record.verifierB64) {
    throw new Error('Offline unlock requires at least one online login first.');
  }
  const salt = b64ToBytes(record.saltB64);
  const expected = b64ToBytes(record.verifierB64);
  const actual = await deriveOfflineVerifier(password, salt);
  if (!constantTimeEqual(actual, expected)) {
    throw new Error('Incorrect email or password.');
  }
  currentUser = { ...record.user, offline: true };
  return currentUser;
}

export function getCsrfToken() {
  return csrfToken;
}

export function getCurrentUser() {
  return currentUser;
}

export async function apiFetch(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !csrfToken && url !== '/api/auth/csrf') {
    try {
      const csrfRes = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
      const csrfData = await csrfRes.json().catch(() => null);
      if (csrfData?.csrf_token) csrfToken = csrfData.csrf_token;
    } catch {
      // Ignore if offline
    }
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    method,
    headers,
  });

  const data = await res.json().catch(() => ({ ok: false, error: { code: 'NON_JSON', message: 'Backend API unavailable on static host.' } }));
  if (data.csrf_token) {
    csrfToken = data.csrf_token;
  }
  if (!res.ok || data.ok === false) {
    const msg = data?.error?.message || `Request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = data?.error?.code || 'ERROR';
    throw err;
  }
  return data;
}

export async function checkSession() {
  try {
    const data = await apiFetch('/api/auth/me');
    if (data.authenticated && data.user) {
      currentUser = data.user;
      return { online: true, user: currentUser };
    }
  } catch {
    // Offline or static host
  }

  const savedEmail = await getSetting('lastLocalUserEmail', null);
  if (savedEmail) {
    const rec = await idbGet('offline_auth', savedEmail);
    if (rec?.user) {
      currentUser = rec.user;
      return { online: navigator.onLine, user: currentUser };
    }
  }
  currentUser = null;
  return { online: navigator.onLine, user: null };
}

export async function login(email, password, remember) {
  const isStaticOrOffline = (err) =>
    err.code === 'LOCAL_PREVIEW' || err.code === 'NON_JSON' || err.status === 404 || err.status === 405 || !err.status;

  if (!navigator.onLine) {
    const u = await verifyOfflineLogin(email, password);
    if (remember) await setSetting('lastLocalUserEmail', email.toLowerCase());
    return u;
  }
  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, remember }),
    });
    currentUser = data.user;
    await storeOfflineVerifier(email, password, data.user);
    if (remember) await setSetting('lastLocalUserEmail', email.toLowerCase());
    return data.user;
  } catch (err) {
    if (isStaticOrOffline(err)) {
      const u = await verifyOfflineLogin(email, password);
      if (remember) await setSetting('lastLocalUserEmail', email.toLowerCase());
      return u;
    }
    throw err;
  }
}

export async function register(email, password, remember) {
  try {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, remember }),
    });
    currentUser = data.user;
    await storeOfflineVerifier(email, password, data.user);
    if (remember) await setSetting('lastLocalUserEmail', email.toLowerCase());
    return data.user;
  } catch (err) {
    // Graceful local-account fallback when hosted on static-only Vercel without PHP/MySQL
    if (err.code === 'LOCAL_PREVIEW' || err.code === 'NON_JSON' || err.status === 404 || err.status === 405 || !err.status) {
      const localUser = { id: uuid(), email: email.toLowerCase(), localOnly: true };
      currentUser = localUser;
      await storeOfflineVerifier(email, password, localUser);
      if (remember) await setSetting('lastLocalUserEmail', email.toLowerCase());
      return localUser;
    }
    throw err;
  }
}

export async function logout() {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
  } catch {
    // Ignore on static host
  } finally {
    currentUser = null;
    await setSetting('lastLocalUserEmail', null);
  }
}

export async function changePassword(currentPassword, newPassword) {
  return apiFetch('/api/auth/password', {
    method: 'POST',
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
}

export async function deleteAccount(password, confirm) {
  const res = await apiFetch('/api/auth/account', {
    method: 'DELETE',
    body: JSON.stringify({ password, confirm }),
  });
  currentUser = null;
  return res;
}

export function evaluatePasswordStrength(pw) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  const labels = ['Too short', 'Weak', 'Fair', 'Good', 'Strong', 'Very strong'];
  const colors = ['#FF6B6B', '#FF6B6B', '#E6B87A', '#E6B87A', '#4CC38A', '#4CC38A'];
  const pct = Math.min(100, Math.round((score / 5) * 100));
  return { score, pct, label: labels[score], color: colors[score] };
}
