/**
 * Veilnote Points, Friends Streaks & Shared Notes Module
 */

import { getSetting, setSetting } from '../core/idb.js';
import { apiFetch, getCurrentUser } from '../core/auth.js';

export async function getPointsSummary() {
  return getSetting('userPoints', { points: 0, level: 1, best_streak: 0 });
}

export async function awardPoints(delta, bestStreak = 0) {
  const cur = await getPointsSummary();
  const nextPoints = (cur.points || 0) + Math.max(0, delta);
  const next = {
    points: nextPoints,
    level: Math.floor(nextPoints / 100) + 1,
    best_streak: Math.max(cur.best_streak || 0, bestStreak),
  };
  await setSetting('userPoints', next);

  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    try {
      const res = await apiFetch('/api/social/points', {
        method: 'POST',
        body: JSON.stringify({ delta, best_streak: next.best_streak }),
      });
      await setSetting('userPoints', {
        points: res.points,
        level: res.level,
        best_streak: res.best_streak,
      });
    } catch {
      // Offline or static host
    }
  }
  return next;
}

export async function getSocialOverview() {
  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    try {
      const res = await apiFetch('/api/social/overview');
      await setSetting('friendsList', res.friends || []);
      await setSetting('sharedNotes', res.shared_notes || []);
      await setSetting('userPoints', {
        points: res.points ?? 0,
        level: res.level ?? 1,
        best_streak: res.best_streak ?? 0,
      });
      return res;
    } catch {
      // Fall back to local cache
    }
  }

  const [pts, friends, shared] = await Promise.all([
    getPointsSummary(),
    getSetting('friendsList', []),
    getSetting('sharedNotes', []),
  ]);
  return {
    points: pts.points,
    level: pts.level,
    best_streak: pts.best_streak,
    friends,
    shared_notes: shared,
  };
}

export async function addFriendByEmail(email) {
  const clean = (email || '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) throw new Error('Enter a valid email.');

  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    const res = await apiFetch('/api/social/friends', {
      method: 'POST',
      body: JSON.stringify({ email: clean }),
    });
    await setSetting('friendsList', res.friends || []);
    return res.friends || [];
  }

  // Local preview mode
  const friends = await getSetting('friendsList', []);
  if (!friends.some((f) => f.email === clean)) {
    friends.push({ id: crypto.randomUUID(), email: clean, points: 120, level: 2, best_streak: 5 });
    await setSetting('friendsList', friends);
  }
  return friends;
}

export async function shareNoteWithFriend(note, email) {
  if (note.vault_id) {
    throw new Error('Safe Folder notes cannot be shared.');
  }
  const clean = (email || '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) throw new Error('Enter a valid friend email.');

  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    await apiFetch('/api/social/share', {
      method: 'POST',
      body: JSON.stringify({ note_id: note.id, email: clean }),
    });
  }
  await awardPoints(15);
}
