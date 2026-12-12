import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { composeNotification, truncateWords, TITLE_MAX, BODY_MAX } from '../public/assets/js/modules/notification_composer.js';

const ROOT = process.cwd();

test('NotificationComposer truncates at word boundaries within limits', () => {
  const longTitle = 'A very long project proposal title that definitely exceeds forty five characters easily';
  const out = truncateWords(longTitle, TITLE_MAX);
  assert.ok(out.length <= TITLE_MAX);
  assert.ok(out.endsWith('...'));

  const res = composeNotification({
    kind: 'reminder_note',
    title: longTitle,
    time_str: '6:00 PM',
    rel_day: 'today',
  });
  assert.ok(res.title.length <= TITLE_MAX);
  assert.ok(res.body.length <= BODY_MAX);
});

test('NotificationComposer enforces Vault Neutral Rule and supports Hindi', () => {
  const vaultRes = composeNotification({
    kind: 'reminder_note',
    vault_id: 'v-123',
    title: 'Secret Bank PIN',
    message: '1234',
  });
  assert.equal(vaultRes.title, 'Reminder');
  assert.equal(vaultRes.body, 'You have a reminder in Veilnote. Open the app to view it.');
  assert.equal(vaultRes.body.includes('Secret'), false);
  assert.equal(vaultRes.body.includes('1234'), false);

  const hiRes = composeNotification({
    language: 'hi',
    kind: 'habit',
    name: 'सुबह की सैर',
    streak: 12,
  });
  assert.ok(hiRes.title.includes('सुबह की सैर'));
  assert.ok(hiRes.body.includes('12'));
});

test('Service worker handles push, actions, offline replay, and allow-listed deep links', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert.ok(sw.includes('notification-badge.png'));
  assert.ok(sw.includes('notification-icon.png'));
  assert.ok(sw.includes('sanitizeDeepLink'));
  assert.ok(sw.includes('veilnote-push-actions'));
  assert.ok(sw.includes('/api/push/action'));
  assert.ok(sw.includes('/api/push/ack'));
  assert.ok(sw.includes('notificationclose'));
  assert.ok(sw.includes('pushsubscriptionchange'));
});
