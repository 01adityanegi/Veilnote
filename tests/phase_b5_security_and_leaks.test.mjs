import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('AdminController notificationsStats requires admin auth and exposes no private content', () => {
  const admin = fs.readFileSync(path.join(ROOT, 'app', 'Controllers', 'AdminController.php'), 'utf8');
  assert.ok(admin.includes('function notificationsStats'));
  assert.ok(admin.includes('AdminMiddleware::requireAdmin'));
  assert.equal(admin.includes('endpoint'), false, 'Admin stats must not expose push endpoints');
  assert.equal(admin.includes('keys_json'), false, 'Admin stats must not expose push keys');
});

test('PushController and PushService never log full endpoints or message bodies', () => {
  const push = fs.readFileSync(path.join(ROOT, 'app', 'Services', 'PushService.php'), 'utf8');
  assert.equal(/logEvent\([^)]*endpoint/i.test(push), false);
  assert.equal(/logEvent\([^)]*message/i.test(push), false);
});

test('Phase B3-B5 JS and docs contain zero emoji and zero CDNs', () => {
  const files = [
    path.join(ROOT, 'public', 'assets', 'js', 'modules', 'notification_composer.js'),
    path.join(ROOT, 'public', 'assets', 'js', 'modules', 'push_client.js'),
    path.join(ROOT, 'public', 'assets', 'js', 'modules', 'notification_health.js'),
    path.join(ROOT, 'docs', 'NOTIFICATIONS.md'),
  ];
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const cdnRe = /https?:\/\/(cdn\.|fonts\.googleapis|unpkg|jsdelivr|cdnjs)/i;
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    assert.equal(emojiRe.test(text), false, `Emoji found in ${f}`);
    assert.equal(cdnRe.test(text), false, `CDN found in ${f}`);
  }
});
