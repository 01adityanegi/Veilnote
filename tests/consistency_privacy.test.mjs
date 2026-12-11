import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function canAccessField({ ownerId, viewerId, visibility, isFriend, isCloseFriend, isBlocked }) {
  if (viewerId === ownerId) return true;
  if (!viewerId || isBlocked) return false;
  if (visibility === 'nobody') return false;
  if (visibility === 'close_friends') return isFriend && isCloseFriend;
  if (visibility === 'friends') return isFriend;
  return false;
}

function filterVisibleHabits(habits, canSeeHabits) {
  if (!canSeeHabits) return [];
  return habits.filter((h) => !h.vault_id && Boolean(h.visible_to_friends));
}

test('privacy matrix enforces nobody, close_friends, friends, and blocked rules', () => {
  const base = { ownerId: 'o1', viewerId: 'v1', isFriend: true, isCloseFriend: false, isBlocked: false };
  assert.equal(canAccessField({ ...base, visibility: 'nobody' }), false);
  assert.equal(canAccessField({ ...base, visibility: 'close_friends' }), false);
  assert.equal(canAccessField({ ...base, visibility: 'close_friends', isCloseFriend: true }), true);
  assert.equal(canAccessField({ ...base, visibility: 'friends' }), true);
  assert.equal(canAccessField({ ...base, visibility: 'friends', isBlocked: true }), false);
  assert.equal(canAccessField({ ...base, visibility: 'friends', isFriend: false }), false);
});

test('hidden habits and vault habits are never exposed', () => {
  const habits = [
    { id: 'h1', name: 'Morning Walk', vault_id: null, visible_to_friends: 1 },
    { id: 'h2', name: 'Private Journal', vault_id: null, visible_to_friends: 0 },
    { id: 'h3', name: 'Vault Secret', vault_id: 'v1', visible_to_friends: 1 },
  ];
  assert.deepEqual(filterVisibleHabits(habits, false), []);
  assert.deepEqual(
    filterVisibleHabits(habits, true).map((h) => h.id),
    ['h1']
  );
});

test('zero emoji policy holds in Phase 4 files', () => {
  const files = [
    'app/Controllers/ConsistencyController.php',
    'app/Controllers/ChallengeController.php',
    'public/assets/js/modules/social/consistency.js',
  ];
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const rel of files) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(emojiRegex.test(content), false, `Emoji found in ${rel}`);
  }
});
