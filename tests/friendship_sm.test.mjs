import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Pure state-machine simulation for mutual friendships, limits, and blocks
class FriendshipStateMachine {
  constructor() {
    this.friends = new Map(); // userId -> Set<userId>
    this.pending = new Map(); // "from->to" -> { message }
    this.blocks = new Set(); // "blocker->blocked"
    this.nudges = new Set(); // "sender->recipient@YYYY-MM-DD"
  }

  isBlocked(a, b) {
    return this.blocks.has(`${a}->${b}`) || this.blocks.has(`${b}->${a}`);
  }

  friendCount(u) {
    return (this.friends.get(u) || new Set()).size;
  }

  outgoingCount(u) {
    let c = 0;
    for (const key of this.pending.keys()) {
      if (key.startsWith(`${u}->`)) c++;
    }
    return c;
  }

  sendRequest(from, to, message = '') {
    if (from === to) throw new Error('SELF');
    if (this.isBlocked(from, to)) throw new Error('BLOCKED');
    if (this.friendCount(from) >= 500) throw new Error('FRIEND_LIMIT');
    if (this.outgoingCount(from) >= 20) throw new Error('PENDING_LIMIT');
    if (this.friends.get(from)?.has(to)) throw new Error('ALREADY_FRIENDS');
    if (this.pending.has(`${from}->${to}`) || this.pending.has(`${to}->${from}`)) throw new Error('REQUEST_EXISTS');
    this.pending.set(`${from}->${to}`, { message: message.slice(0, 140) });
  }

  acceptRequest(accepter, requester) {
    if (!this.pending.has(`${requester}->${accepter}`)) throw new Error('NOT_FOUND');
    if (this.friendCount(accepter) >= 500) throw new Error('FRIEND_LIMIT');
    this.pending.delete(`${requester}->${accepter}`);
    if (!this.friends.has(accepter)) this.friends.set(accepter, new Set());
    if (!this.friends.has(requester)) this.friends.set(requester, new Set());
    this.friends.get(accepter).add(requester);
    this.friends.get(requester).add(accepter);
  }

  block(blocker, target) {
    this.blocks.add(`${blocker}->${target}`);
    this.pending.delete(`${blocker}->${target}`);
    this.pending.delete(`${target}->${blocker}`);
    this.friends.get(blocker)?.delete(target);
    this.friends.get(target)?.delete(blocker);
  }

  nudge(sender, recipient, dateStr) {
    if (!this.friends.get(sender)?.has(recipient)) throw new Error('NOT_FRIENDS');
    const key = `${sender}->${recipient}@${dateStr}`;
    if (this.nudges.has(key)) throw new Error('NUDGE_LIMIT');
    this.nudges.add(key);
  }
}

test('mutual friendship state machine: request, accept, and block symmetry', () => {
  const sm = new FriendshipStateMachine();
  sm.sendRequest('u1', 'u2', 'Hi!');
  assert.equal(sm.outgoingCount('u1'), 1);
  sm.acceptRequest('u2', 'u1');
  assert.equal(sm.friendCount('u1'), 1);
  assert.equal(sm.friendCount('u2'), 1);

  sm.nudge('u1', 'u2', '2026-12-11');
  assert.throws(() => sm.nudge('u1', 'u2', '2026-12-11'), /NUDGE_LIMIT/);

  sm.block('u2', 'u1');
  assert.equal(sm.friendCount('u1'), 0);
  assert.equal(sm.friendCount('u2'), 0);
  assert.throws(() => sm.sendRequest('u1', 'u2'), /BLOCKED/);
});

test('outgoing request limit enforces max 20 pending', () => {
  const sm = new FriendshipStateMachine();
  for (let i = 0; i < 20; i++) {
    sm.sendRequest('u1', `t${i}`);
  }
  assert.throws(() => sm.sendRequest('u1', 't21'), /PENDING_LIMIT/);
});

test('zero emoji policy holds in Phase 2 files', () => {
  const files = [
    'app/Models/Friendship.php',
    'app/Models/Notification.php',
    'app/Controllers/FriendController.php',
    'app/Controllers/NotificationController.php',
    'public/assets/js/modules/social/queue.js',
    'public/assets/js/modules/social/friends.js',
    'public/assets/js/modules/social/notifications.js',
  ];
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const rel of files) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(emojiRegex.test(content), false, `Emoji found in ${rel}`);
  }
});
