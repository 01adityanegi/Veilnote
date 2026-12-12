import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  spinner12Html,
  brandArcSpinnerHtml,
  skeletonScreenHtml,
  withLoaderTiming,
} from '../public/assets/js/motion/loaders.js';

const ROOT = process.cwd();

test('Loader Kit renders accessible spinners and skeletons for all screens', () => {
  assert.ok(spinner12Html('md').includes('role="status"'));
  assert.ok(brandArcSpinnerHtml(32).includes('role="status"'));
  for (const screen of ['notes', 'tasks', 'habits', 'boards', 'gallery', 'feed', 'leaderboard', 'profile']) {
    const html = skeletonScreenHtml(screen, 2);
    assert.ok(html.includes('aria-busy="true"'), `Missing aria-busy on ${screen} skeleton`);
  }
});

test('withLoaderTiming skips skeleton under 200ms and holds >= 400ms when shown', async () => {
  const attrs = {};
  const fakeEl = {
    innerHTML: '',
    setAttribute: (k, v) => { attrs[k] = v; },
    removeAttribute: (k) => { delete attrs[k]; },
    querySelectorAll: () => [],
  };

  let rendered = null;
  await withLoaderTiming(
    fakeEl,
    () => Promise.resolve('fast'),
    '<div class="skel"></div>',
    (res) => { rendered = res; }
  );
  assert.equal(fakeEl.innerHTML, '', 'Fast task (<200ms) must not flash skeleton');
  assert.equal(rendered, 'fast');

  const t0 = Date.now();
  await withLoaderTiming(
    fakeEl,
    () => new Promise((r) => setTimeout(() => r('slow'), 240)),
    '<div class="skel"></div>',
    (res) => { rendered = res; }
  );
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 580, `Expected >=200ms delay + >=400ms hold, got ${elapsed}ms`);
  assert.equal(rendered, 'slow');
});

test('loaders.js is precached in sw.js and documented in docs/loaders.md', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert.ok(sw.includes('/assets/js/motion/loaders.js'));
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'loaders.md')));
});
