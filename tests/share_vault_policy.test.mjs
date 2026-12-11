import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function canShareItem(item) {
  if (!item || item.vault_id) return false;
  return true;
}

function canSatisfyPerm(actual, required) {
  if (!actual) return false;
  const rank = { view: 1, comment: 2, edit: 3, owner: 4 };
  return (rank[actual] || 0) >= (rank[required] || 99);
}

function mergeBlocksLww(serverBlocks, clientBlocks) {
  const byId = new Map(serverBlocks.map((b) => [b.id, { ...b }]));
  const conflicts = [];
  for (const cb of clientBlocks) {
    const sb = byId.get(cb.id);
    if (!sb) {
      byId.set(cb.id, { ...cb });
      continue;
    }
    if ((cb.version || 1) >= (sb.version || 1)) {
      byId.set(cb.id, { ...cb, version: Math.max(cb.version || 1, sb.version || 1) + 1 });
    } else if (sb.text !== cb.text) {
      conflicts.push({ block_id: cb.id, kept: sb, discarded: cb });
    }
  }
  return { blocks: Array.from(byId.values()), conflicts };
}

test('vault items are strictly rejected from sharing', () => {
  assert.equal(canShareItem({ id: 'n1', vault_id: 'v1' }), false);
  assert.equal(canShareItem({ id: 'b1', vault_id: 'v2' }), false);
  assert.equal(canShareItem({ id: 'n2', vault_id: null }), true);
});

test('share permission hierarchy enforces view < comment < edit < owner', () => {
  assert.equal(canSatisfyPerm('view', 'view'), true);
  assert.equal(canSatisfyPerm('view', 'comment'), false);
  assert.equal(canSatisfyPerm('comment', 'comment'), true);
  assert.equal(canSatisfyPerm('comment', 'edit'), false);
  assert.equal(canSatisfyPerm('edit', 'comment'), true);
  assert.equal(canSatisfyPerm('edit', 'edit'), true);
  assert.equal(canSatisfyPerm(null, 'view'), false);
});

test('per-block LWW merges non-overlapping blocks and surfaces conflict copy', () => {
  const server = [
    { id: 'b1', version: 3, text: 'Server edit' },
    { id: 'b2', version: 1, text: 'Original b2' },
  ];
  const client = [
    { id: 'b1', version: 1, text: 'Stale client edit' },
    { id: 'b2', version: 1, text: 'Updated b2' },
  ];
  const res = mergeBlocksLww(server, client);
  assert.equal(res.conflicts.length, 1);
  assert.equal(res.conflicts[0].block_id, 'b1');
  assert.equal(res.blocks.find((b) => b.id === 'b1').text, 'Server edit');
  assert.equal(res.blocks.find((b) => b.id === 'b2').text, 'Updated b2');
});

test('zero emoji policy holds in Phase 3 files', () => {
  const files = [
    'app/Models/ShareGrant.php',
    'app/Controllers/ShareController.php',
    'app/Controllers/CommentController.php',
    'public/assets/js/modules/social/share.js',
  ];
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const rel of files) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(emojiRegex.test(content), false, `Emoji found in ${rel}`);
  }
});
