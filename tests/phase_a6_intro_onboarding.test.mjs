import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const MOTION_DIR = path.join(ROOT, 'public', 'assets', 'js', 'motion');

test('intro and onboarding assets are under 60 KB total and precached', () => {
  const intro = fs.readFileSync(path.join(MOTION_DIR, 'intro.js'), 'utf8');
  const onboarding = fs.readFileSync(path.join(MOTION_DIR, 'onboarding.js'), 'utf8');
  const totalBytes = Buffer.byteLength(intro + onboarding, 'utf8');
  const gzBytes = zlib.gzipSync(intro + onboarding, { level: 9 }).length;
  assert.ok(totalBytes < 61440, `Intro + onboarding raw size ${totalBytes} exceeds 60 KB`);
  assert.ok(gzBytes < 16384, `Intro + onboarding gzipped size ${gzBytes} unexpectedly large`);

  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert.ok(sw.includes('/assets/js/motion/intro.js'));
  assert.ok(sw.includes('/assets/js/motion/onboarding.js'));
});

test('intro and onboarding never mention vault and contain zero emoji or CDNs', () => {
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const cdnRe = /https?:\/\/(cdn\.|fonts\.googleapis|unpkg|jsdelivr|cdnjs)/i;
  for (const name of ['intro.js', 'onboarding.js']) {
    const text = fs.readFileSync(path.join(MOTION_DIR, name), 'utf8');
    assert.equal(/\bvault\b/i.test(text), false, `${name} must not mention vault`);
    assert.equal(emojiRe.test(text), false, `Emoji found in ${name}`);
    assert.equal(cdnRe.test(text), false, `CDN found in ${name}`);
  }
});
