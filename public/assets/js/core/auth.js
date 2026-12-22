/**
 * Veilnote Auth Client, Offline PBKDF2 Verifier & Password Strength Helper
 */

import { idbGet, idbPut, getSetting, setSetting, uuid } from './idb.js';

const OFFLINE_PBKDF2_ITERS = 600000;

let csrfToken = '';
let currentUser = null;
let sessionExpired = false;

export function isSessionExpired() {
  return sessionExpired;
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
      sessionExpired = false;
      await setSetting('lastAuthUser', { id: currentUser.id, email: currentUser.email || '' });
      return { online: true, user: currentUser, expired: false };
    }
    // Server explicitly says unauthenticated: check if user had a previous session
    const prevUser = await getSetting('lastAuthUser', null);
    if (prevUser && prevUser.id) {
      sessionExpired = true;
      currentUser = null;
      return { online: true, user: null, expired: true, previousUser: prevUser };
    }
    sessionExpired = false;
    currentUser = null;
    return { online: true, user: null, expired: false };
  } catch {
    // Offline or static host: never treat network failure as logout
  }

  const savedEmail = await getSetting('lastLocalUserEmail', null);
  if (savedEmail) {
    const rec = await idbGet('offline_auth', savedEmail);
    if (rec?.user) {
      currentUser = { ...rec.user, offline: true };
      sessionExpired = false;
      return { online: navigator.onLine, user: currentUser, expired: false };
    }
  }
  const prevUser = await getSetting('lastAuthUser', null);
  if (prevUser && prevUser.id) {
    currentUser = { ...prevUser, offline: true };
    sessionExpired = false;
    return { online: navigator.onLine, user: currentUser, expired: false };
  }
  currentUser = null;
  sessionExpired = false;
  return { online: navigator.onLine, user: null, expired: false };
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
    sessionExpired = false;
    await storeOfflineVerifier(email, password, data.user);
    await setSetting('lastAuthUser', { id: data.user.id, email: data.user.email || email.toLowerCase() });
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

export async function register(email, password, remember, extra = {}) {
  const ageBand = extra.age_band || '18_plus';
  if (ageBand === 'under_13') {
    throw new Error('Accounts are not available for users under 13.');
  }
  if (extra.consent === false) {
    throw new Error('Please accept the Community Guidelines and Privacy Policy.');
  }
  try {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        remember,
        username: extra.username || '',
        display_name: extra.display_name || '',
        age_band: ageBand,
        consent: extra.consent !== false,
      }),
    });
    currentUser = data.user;
    sessionExpired = false;
    if (data.profile) {
      await setSetting('localProfile', data.profile);
    }
    await storeOfflineVerifier(email, password, data.user);
    await setSetting('lastAuthUser', { id: data.user.id, email: data.user.email || email.toLowerCase() });
    if (remember) await setSetting('lastLocalUserEmail', email.toLowerCase());
    return data.user;
  } catch (err) {
    // Graceful local-account fallback when hosted on static-only host without PHP/MySQL
    if (err.code === 'LOCAL_PREVIEW' || err.code === 'NON_JSON' || err.status === 404 || err.status === 405 || !err.status) {
      const localUser = { id: uuid(), email: email.toLowerCase(), localOnly: true };
      const isMinor = ageBand === '13_17';
      const fallbackUsername = (extra.username || email.split('@')[0] || 'veiluser').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'veiluser';
      const localProfile = {
        user_id: localUser.id,
        email: localUser.email,
        username: fallbackUsername,
        display_name: extra.display_name || fallbackUsername,
        bio: '',
        privacy_mode: isMinor ? 'private' : 'friends',
        age_band: ageBand,
        is_minor_restricted: isMinor,
        email_verified: false,
        joined_at: new Date().toISOString(),
        level: 1,
        total_points: 0,
        best_streak: 0,
        friend_count: 0,
        avatar_path: extra.avatar_data_url || null,
        paintings: [],
        badges: [],
      };
      currentUser = localUser;
      await setSetting('localProfile', localProfile);
      await storeOfflineVerifier(email, password, localUser);
      if (remember) await setSetting('lastLocalUserEmail', email.toLowerCase());
      return localUser;
    }
    throw err;
  }
}

export async function checkUsernameAvailability(username) {
  const clean = (username || '').trim();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(clean)) {
    return { available: false, reason: 'Use 3-20 letters, numbers, or underscores.' };
  }
  try {
    const res = await apiFetch(`/api/profile/username-check?u=${encodeURIComponent(clean)}`);
    return { available: Boolean(res.available), reason: res.reason || null };
  } catch {
    const reserved = ['admin', 'veilnote', 'support', 'moderator', 'system', 'root'];
    if (reserved.includes(clean.toLowerCase())) {
      return { available: false, reason: 'This username is reserved.' };
    }
    return { available: true, reason: null };
  }
}

export async function verifyEmailToken(token) {
  return apiFetch('/api/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

export async function resendVerificationEmail() {
  return apiFetch('/api/auth/resend-verification', {
    method: 'POST',
    body: '{}',
  });
}

export async function forgotPassword(email) {
  return apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function resetPasswordWithToken(token, newPassword) {
  return apiFetch('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, new_password: newPassword }),
  });
}

export async function logout() {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
  } catch {
    // Ignore on static host
  } finally {
    // Never clear local notes/tasks/habits/boards on logout; clear only session state
    currentUser = null;
    sessionExpired = false;
    await setSetting('lastLocalUserEmail', null);
    await setSetting('lastAuthUser', null);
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

export async function getOrCreateDeviceId() {
  let devId = await getSetting('veilnoteDeviceId', null);
  if (!devId) {
    devId = uuid();
    await setSetting('veilnoteDeviceId', devId);
  }
  return devId;
}

export async function setLocalPasscode(passcode, user = currentUser) {
  const pin = String(passcode || '').trim();
  if (pin.length < 4 || pin.length > 32) {
    throw new Error('Local passcode must be 4 to 32 characters.');
  }
  const uid = user?.id || 'local';
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const verifier = await deriveOfflineVerifier(pin, salt);
  await idbPut('local_passcode', {
    user_id: uid,
    saltB64: bytesToB64(salt),
    verifierB64: bytesToB64(verifier),
    user: user || { id: uid, email: user?.email || 'local' },
    updatedAt: new Date().toISOString(),
  });
  return { ok: true };
}

export async function hasLocalPasscode(userId = currentUser?.id || 'local') {
  const rec = await idbGet('local_passcode', userId);
  return Boolean(rec && rec.saltB64 && rec.verifierB64);
}

export async function verifyLocalPasscode(passcode, userId = 'local') {
  const pin = String(passcode || '').trim();
  let rec = await idbGet('local_passcode', userId);
  if (!rec) {
    const all = await import('./idb.js').then((m) => m.idbGetAll('local_passcode'));
    rec = all[0] || null;
  }
  if (!rec || !rec.saltB64 || !rec.verifierB64) {
    throw new Error('No local passcode configured on this device.');
  }
  const salt = b64ToBytes(rec.saltB64);
  const expected = b64ToBytes(rec.verifierB64);
  const actual = await deriveOfflineVerifier(pin, salt);
  if (!constantTimeEqual(actual, expected)) {
    throw new Error('Incorrect local passcode.');
  }
  currentUser = { ...rec.user, offline: true };
  return currentUser;
}
