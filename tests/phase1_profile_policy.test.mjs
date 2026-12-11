import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Pure logic helpers mirroring auth.js / UserProfile.php rules
function validateUsernameLocal(u) {
  const clean = (u || '').trim();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(clean)) return false;
  const reserved = ['admin', 'veilnote', 'support', 'moderator', 'system', 'root'];
  if (reserved.includes(clean.toLowerCase())) return false;
  return true;
}

function evaluatePasswordStrength(pw) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return score;
}

function computeSignupDefaults(ageBand) {
  if (ageBand === 'under_13') return { allowed: false };
  if (ageBand === '13_17') return { allowed: true, privacyMode: 'private', isMinorRestricted: true };
  return { allowed: true, privacyMode: 'friends', isMinorRestricted: false };
}

test('username validation enforces 3-20 alphanumeric/underscore and reserved words', () => {
  assert.equal(validateUsernameLocal('ab'), false);
  assert.equal(validateUsernameLocal('a'.repeat(21)), false);
  assert.equal(validateUsernameLocal('bad-name!'), false);
  assert.equal(validateUsernameLocal('admin'), false);
  assert.equal(validateUsernameLocal('veilnote'), false);
  assert.equal(validateUsernameLocal('meera_01'), true);
});

test('age band gate blocks under_13 and restricts 13_17 to private', () => {
  assert.deepEqual(computeSignupDefaults('under_13'), { allowed: false });
  assert.deepEqual(computeSignupDefaults('13_17'), {
    allowed: true,
    privacyMode: 'private',
    isMinorRestricted: true,
  });
  assert.deepEqual(computeSignupDefaults('18_plus'), {
    allowed: true,
    privacyMode: 'friends',
    isMinorRestricted: false,
  });
});

test('password strength increases with length and character classes', () => {
  assert.equal(evaluatePasswordStrength('short'), 0);
  assert.ok(evaluatePasswordStrength('StrongPass!2026') >= 4);
});

test('zero emoji policy holds in Phase 1 social files', () => {
  const files = [
    'public/index.html',
    'public/assets/css/social.css',
    'public/assets/js/modules/social/index.js',
    'public/assets/js/modules/social/profile.js',
    'app/Controllers/ProfileController.php',
    'app/Controllers/PrivacyController.php',
  ];
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const rel of files) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(emojiRegex.test(content), false, `Emoji found in ${rel}`);
  }
});
