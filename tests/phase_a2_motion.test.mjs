import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import { createSpring, springToLinearCss } from '../public/assets/js/motion/spring.js';
import { rubberBand } from '../public/assets/js/motion/gestures.js';
import { SPRING } from '../public/assets/js/motion/tokens.js';

const ROOT = process.cwd();
const MOTION_DIR = path.join(ROOT, 'public', 'assets', 'js', 'motion');

test('core motion library gzipped bundle is under 8 KB (8192 bytes)', () => {
  const coreFiles = [
    'tokens.js',
    'scheduler.js',
    'spring.js',
    'gestures.js',
    'flip.js',
    'haptics.js',
    'press.js',
    'index.js',
  ];
  const combined = coreFiles.map((f) => fs.readFileSync(path.join(MOTION_DIR, f), 'utf8')).join('\n');
  const gz = zlib.gzipSync(combined, { level: 9 });
  assert.ok(gz.length < 8192, `Motion core gzipped size ${gz.length} bytes exceeds 8192 bytes`);
});

test('spring solver settles and supports live velocity retargeting', () => {
  const s = createSpring({ ...SPRING.snappy, from: 0, to: 100 });
  let res;
  for (let i = 0; i < 15; i++) res = s.step(1 / 60);
  assert.ok(res.value > 0 && res.value < 105);
  assert.ok(res.velocity > 0);
  const velBefore = res.velocity;
  s.retarget(20);
  assert.equal(s.velocity, velBefore, 'retarget must preserve velocity without resetting to zero');
  for (let i = 0; i < 180; i++) res = s.step(1 / 60);
  assert.equal(res.done, true);
  assert.equal(res.value, 20);
});

test('springToLinearCss produces a valid CSS linear() curve', () => {
  const { easing, durationMs } = springToLinearCss(SPRING.smooth);
  assert.ok(easing.startsWith('linear(0, '));
  assert.ok(easing.endsWith(', 1)'));
  assert.ok(durationMs > 300 && durationMs < 1200);
});

test('rubberBand applies iOS-style resistance', () => {
  const pulled = rubberBand(120, 300, 0.55);
  assert.ok(pulled > 0 && pulled < 120);
  const neg = rubberBand(-120, 300, 0.55);
  assert.equal(neg, -pulled);
});

test('motion CSS and JS contain no layout-property animations, no emoji, and no CDNs', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'assets', 'css', 'motion.css'), 'utf8');
  assert.equal(/transition\s*:[^;]*\b(width|height|top|left)\b/i.test(css), false, 'Layout property animated in motion.css');
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const cdnRe = /https?:\/\/(cdn\.|fonts\.googleapis|unpkg|jsdelivr|cdnjs)/i;
  for (const file of fs.readdirSync(MOTION_DIR)) {
    const text = fs.readFileSync(path.join(MOTION_DIR, file), 'utf8');
    assert.equal(emojiRe.test(text), false, `Emoji found in ${file}`);
    assert.equal(cdnRe.test(text), false, `CDN found in ${file}`);
  }
});
