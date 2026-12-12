import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  isNativeApp,
  getNativePlatform,
  triggerNativeHaptic,
  scheduleNativeLocalNotification,
  setNativeAppIcon,
} from '../public/assets/js/core/native_bridge.js';

const ROOT = process.cwd();

test('Capacitor native_bridge falls back safely in Web PWA mode', async () => {
  assert.equal(isNativeApp(), false);
  assert.equal(getNativePlatform(), 'web');
  assert.equal(await triggerNativeHaptic('light'), false);
  assert.equal(await scheduleNativeLocalNotification({ title: 'Test', body: 'Body', atMs: Date.now() + 1000 }), false);
  assert.equal(await setNativeAppIcon('amber'), false);
});

test('Capacitor docs and bridge contain zero emoji and zero CDNs and are precached', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert.ok(sw.includes('/assets/js/core/native_bridge.js'));
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'CAPACITOR.md'), 'utf8');
  const bridge = fs.readFileSync(path.join(ROOT, 'public', 'assets', 'js', 'core', 'native_bridge.js'), 'utf8');
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const cdnRe = /https?:\/\/(cdn\.|fonts\.googleapis|unpkg|jsdelivr|cdnjs)/i;
  for (const text of [doc, bridge]) {
    assert.equal(emojiRe.test(text), false);
    assert.equal(cdnRe.test(text), false);
  }
});
