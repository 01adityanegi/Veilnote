import test from 'node:test';
import assert from 'node:assert/strict';

// Pure-JS check for URL safety & checklist markdown conversion logic
function isSafeLinkHref(href) {
  return /^(https?:|mailto:|tel:)/i.test((href || '').trim());
}

function parseChecklistLine(line) {
  const clean = line.replace(/^[-*]\s*(\[[ xX]\]\s*)?/, '').trim();
  const done = /^[-*]\s*\[[xX]\]/.test(line);
  return { clean, done };
}

test('isSafeLinkHref blocks javascript: and data: URIs', () => {
  assert.equal(isSafeLinkHref('https://example.com'), true);
  assert.equal(isSafeLinkHref('mailto:user@example.com'), true);
  assert.equal(isSafeLinkHref('javascript:alert(1)'), false);
  assert.equal(isSafeLinkHref('data:text/html,<script>alert(1)</script>'), false);
});

test('parseChecklistLine preserves done state from markdown lines', () => {
  assert.deepEqual(parseChecklistLine('- [x] Sourdough loaf'), { clean: 'Sourdough loaf', done: true });
  assert.deepEqual(parseChecklistLine('- [ ] Fresh basil'), { clean: 'Fresh basil', done: false });
});
