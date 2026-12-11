import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

class PointsEngineSim {
  constructor(nowSec = 1700000000) {
    this.nowSec = nowSec;
    this.ledger = [];
    this.seenKeys = new Set();
  }

  countToday(userId, action) {
    return this.ledger.filter((e) => e.userId === userId && e.action === action).length;
  }

  award(userId, action, points, key, clientTsSec = null) {
    if (points <= 0) return 0;
    if (this.seenKeys.has(key)) return 0;
    let flagged = false;
    if (clientTsSec !== null) {
      if (this.nowSec - clientTsSec > 86400) return 0; // Backdated >24h
      if (Math.abs(clientTsSec - this.nowSec) > 300) flagged = true;
    }
    this.seenKeys.add(key);
    this.ledger.push({ userId, action, points, key, flagged });
    return points;
  }

  awardTask(userId, task) {
    if (this.countToday(userId, 'task_complete') >= 10) return 0;
    if (this.nowSec - task.createdAtSec < 60) return 0; // Anti-cheat 60s cooldown
    return this.award(userId, 'task_complete', 5, `task:${userId}:${task.id}`);
  }

  awardHabit(userId, habitId, status, streakDay) {
    if (status !== 'done') return 0; // Frozen/skipped earn 0
    let total = 0;
    if (this.countToday(userId, 'habit_complete') < 5) {
      total += this.award(userId, 'habit_complete', 10, `habit:${userId}:${habitId}`);
    }
    if (streakDay > 0) {
      total += this.award(userId, 'daily_streak_bonus', Math.min(30, 2 * streakDay), `streak:${userId}`);
    }
    const milestones = { 7: 50, 14: 100, 30: 250, 60: 500, 100: 1000, 365: 5000 };
    if (milestones[streakDay]) {
      total += this.award(userId, `milestone_${streakDay}`, milestones[streakDay], `ms:${userId}:${habitId}:${streakDay}`);
    }
    return total;
  }
}

test('task completion enforces 60s cooldown, daily cap of 10, and idempotency', () => {
  const pe = new PointsEngineSim(1700001000);
  // Rapid create-and-complete (<60s) earns 0
  assert.equal(pe.awardTask('u1', { id: 't0', createdAtSec: 1700000970 }), 0);
  // Valid task earns +5, duplicate earns 0
  assert.equal(pe.awardTask('u1', { id: 't1', createdAtSec: 1700000000 }), 5);
  assert.equal(pe.awardTask('u1', { id: 't1', createdAtSec: 1700000000 }), 0);
  // Cap at 10 tasks/day
  for (let i = 2; i <= 12; i++) {
    pe.awardTask('u1', { id: `t${i}`, createdAtSec: 1700000000 });
  }
  assert.equal(pe.countToday('u1', 'task_complete'), 10);
});

test('habit streak bonus caps at +30, awards milestones, and denies frozen/skipped days', () => {
  const pe = new PointsEngineSim(1700001000);
  assert.equal(pe.awardHabit('u1', 'h1', 'frozen', 7), 0);
  assert.equal(pe.awardHabit('u1', 'h1', 'skipped', 7), 0);
  // Day 7: +10 habit + 14 streak + 50 milestone = 74
  assert.equal(pe.awardHabit('u1', 'h1', 'done', 7), 74);

  const pe2 = new PointsEngineSim(1700001000);
  // Day 20: +10 habit + 30 capped streak = 40
  assert.equal(pe2.awardHabit('u2', 'h2', 'done', 20), 40);
});

test('backdated logs >24h earn 0 and clock skew >300s is flagged', () => {
  const pe = new PointsEngineSim(1700000000);
  assert.equal(pe.award('u1', 'habit_complete', 10, 'k1', 1700000000 - 90000), 0);
  assert.equal(pe.award('u1', 'habit_complete', 10, 'k2', 1700000000 + 600), 10);
  assert.equal(pe.ledger[0].flagged, true);
});

test('zero emoji policy holds in Phase 5 files', () => {
  const files = [
    'app/Config/gamification.php',
    'app/Services/PointsService.php',
    'app/Controllers/PointsController.php',
    'public/assets/js/modules/social/gamification.js',
  ];
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const rel of files) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(emojiRegex.test(content), false, `Emoji found in ${rel}`);
  }
});
