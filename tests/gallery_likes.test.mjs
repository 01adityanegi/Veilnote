import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

class GallerySim {
  constructor() {
    this.paintings = new Map();
    this.likes = new Set(); // "paintingId:userId"
  }

  publish(user, board, visibility) {
    if (!user.emailVerified) throw new Error('EMAIL_VERIFICATION_REQUIRED');
    if (board.vault_id) throw new Error('VAULT_FORBIDDEN');
    if (visibility === 'public') {
      if (user.isMinorRestricted) throw new Error('MINOR_RESTRICTION');
      if (user.ageHours < 24) throw new Error('NEW_ACCOUNT_WAIT');
    }
    const id = `p_${this.paintings.size + 1}`;
    this.paintings.set(id, { id, ownerId: user.id, likeCount: 0, visibility });
    return id;
  }

  like(paintingId, userId) {
    const p = this.paintings.get(paintingId);
    if (!p) throw new Error('NOT_FOUND');
    const key = `${paintingId}:${userId}`;
    if (this.likes.has(key)) return p.likeCount; // Idempotent unique constraint
    this.likes.add(key);
    p.likeCount++;
    return p.likeCount;
  }
}

test('duplicate likes are impossible and vault boards cannot publish', () => {
  const g = new GallerySim();
  const adult = { id: 'u1', emailVerified: true, isMinorRestricted: false, ageHours: 48 };
  assert.throws(() => g.publish(adult, { id: 'b_vault', vault_id: 'v1' }, 'public'), /VAULT_FORBIDDEN/);

  const pid = g.publish(adult, { id: 'b1', vault_id: null }, 'public');
  assert.equal(g.like(pid, 'u2'), 1);
  assert.equal(g.like(pid, 'u2'), 1); // Duplicate prevented
});

test('new accounts (<24h) and 13-17 accounts cannot publish publicly', () => {
  const g = new GallerySim();
  assert.throws(
    () => g.publish({ id: 'u_new', emailVerified: true, isMinorRestricted: false, ageHours: 5 }, { id: 'b1', vault_id: null }, 'public'),
    /NEW_ACCOUNT_WAIT/
  );
  assert.throws(
    () => g.publish({ id: 'u_minor', emailVerified: true, isMinorRestricted: true, ageHours: 100 }, { id: 'b2', vault_id: null }, 'public'),
    /MINOR_RESTRICTION/
  );
});

test('zero emoji policy holds in Phase 6 files', () => {
  const files = [
    'app/Controllers/GalleryController.php',
    'public/assets/js/modules/social/gallery.js',
  ];
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const rel of files) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(emojiRegex.test(content), false, `Emoji found in ${rel}`);
  }
});
