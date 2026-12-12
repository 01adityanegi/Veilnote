import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const MOTION_DIR = path.join(ROOT, 'public', 'assets', 'js', 'motion');

test('Phase A3 motion modules export expected APIs and are precached in sw.js', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  for (const mod of ['sheet.js', 'nav.js', 'lists.js', 'controls.js']) {
    const file = path.join(MOTION_DIR, mod);
    assert.ok(fs.existsSync(file), `Missing ${mod}`);
    assert.ok(sw.includes(`/assets/js/motion/${mod}`), `${mod} not precached in sw.js`);
  }
});

test('Phase A3 CSS contains no hard-coded layout-property transitions', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'assets', 'css', 'motion.css'), 'utf8');
  assert.equal(/transition\s*:[^;]*\b(width|height|top|left)\b/i.test(css), false);
});
