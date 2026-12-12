import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PUBLIC = path.join(ROOT, 'public');

test('manifest.json contains valid any and maskable icons that exist on disk', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'manifest.json'), 'utf8'));
  assert.equal(manifest.name, 'Veilnote');
  const purposes = new Set(manifest.icons.map((i) => `${i.sizes}:${i.purpose}:${i.type}`));
  assert.ok(purposes.has('192x192:any:image/png'));
  assert.ok(purposes.has('512x512:any:image/png'));
  assert.ok(purposes.has('192x192:maskable:image/png'));
  assert.ok(purposes.has('512x512:maskable:image/png'));

  for (const icon of manifest.icons) {
    const filePath = path.join(PUBLIC, icon.src.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `Missing manifest icon: ${icon.src}`);
  }
});

test('index.html startup images, favicons, and brand assets exist on disk', () => {
  const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  const hrefMatches = [...html.matchAll(/(?:href|content)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(hrefMatches.length >= 20, 'Expected startup images and favicons in index.html');
  for (const rel of hrefMatches) {
    const filePath = path.join(PUBLIC, rel.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `Missing linked asset: ${rel}`);
  }
});

test('Phase A1 brand files contain zero emoji and zero external CDN URLs', () => {
  const files = [
    path.join(PUBLIC, 'manifest.json'),
    path.join(PUBLIC, 'index.html'),
    path.join(ROOT, 'docs', 'brand.md'),
  ];
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const cdnRe = /https?:\/\/(cdn\.|fonts\.googleapis|unpkg|jsdelivr|cdnjs)/i;
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    assert.equal(emojiRe.test(text), false, `Emoji found in ${f}`);
    assert.equal(cdnRe.test(text), false, `CDN URL found in ${f}`);
  }
});
