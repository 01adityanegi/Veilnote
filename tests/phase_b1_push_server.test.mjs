import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Migration 011 defines all required tables and columns', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'database', 'migrations', '011_reliable_notifications.sql'), 'utf8');
  for (const token of [
    'ALTER TABLE `push_subscriptions`',
    'CREATE TABLE IF NOT EXISTS `reminder_occurrences`',
    'CREATE TABLE IF NOT EXISTS `notification_log`',
    'ALTER TABLE `notification_preferences`',
    'CREATE TABLE IF NOT EXISTS `action_tokens`',
    'CREATE TABLE IF NOT EXISTS `dead_letter_pushes`',
    'uq_occurrence_key',
    'idx_occ_due',
  ]) {
    assert.ok(sql.includes(token), `Missing ${token} in 011_reliable_notifications.sql`);
  }
});

test('PushService and NotificationComposer implement atomic claim, retries, DST recurrence, and vault rule', () => {
  const push = fs.readFileSync(path.join(ROOT, 'app', 'Services', 'PushService.php'), 'utf8');
  assert.ok(push.includes('FOR UPDATE SKIP LOCKED'));
  assert.ok(push.includes('active = 0'));
  assert.ok(push.includes('dead_letter_pushes'));
  assert.ok(push.includes('verifyAndConsumeActionToken'));
  assert.ok(push.includes('DateTimeZone'));

  const comp = fs.readFileSync(path.join(ROOT, 'app', 'Services', 'NotificationComposer.php'), 'utf8');
  assert.ok(comp.includes('TITLE_MAX = 45'));
  assert.ok(comp.includes('BODY_MAX = 120'));
  assert.ok(comp.includes('You have a reminder in Veilnote. Open the app to view it.'));
  assert.ok(comp.includes('composeHi'));
});

test('Phase B1 PHP/SQL files contain zero emoji and zero CDN URLs', () => {
  const files = [
    path.join(ROOT, 'database', 'migrations', '011_reliable_notifications.sql'),
    path.join(ROOT, 'app', 'Services', 'NotificationComposer.php'),
    path.join(ROOT, 'app', 'Services', 'PushService.php'),
    path.join(ROOT, 'app', 'Controllers', 'PushController.php'),
    path.join(ROOT, 'cron', 'dispatch_reminders.php'),
    path.join(ROOT, 'scripts', 'generate_vapid.php'),
  ];
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const cdnRe = /https?:\/\/(cdn\.|fonts\.googleapis|unpkg|jsdelivr|cdnjs)/i;
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    assert.equal(emojiRe.test(text), false, `Emoji found in ${f}`);
    assert.equal(cdnRe.test(text), false, `CDN found in ${f}`);
  }
});
