import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 6: Design tokens include 8-pt grid, z-index scale, 5 accents, and Calm mode', () => {
  const tokensCss = fs.readFileSync(path.join(ROOT, 'public/assets/css/tokens.css'), 'utf8');
  assert.match(tokensCss, /--sp-1:\s*4px/);
  assert.match(tokensCss, /--sp-4:\s*16px/);
  assert.match(tokensCss, /--z-toast:\s*1300/);
  assert.match(tokensCss, /data-accent="indigo"/);
  assert.match(tokensCss, /data-accent="emerald"/);
  assert.match(tokensCss, /data-accent="amber"/);
  assert.match(tokensCss, /data-accent="rose"/);
  assert.match(tokensCss, /data-accent="slate"/);
  assert.match(tokensCss, /data-calm="true"/);
  assert.match(tokensCss, /data-density="compact"/);
});

test('Phase 6: i18n supports English and Hindi and Component Gallery is wired and precached', async () => {
  const { t } = await import(path.join(ROOT, 'public/assets/js/core/i18n.js'));
  assert.equal(t('notes', 'en'), 'Notes');
  assert.equal(t('notes', 'hi'), 'नोट्स');
  assert.equal(t('all_restored', 'en'), 'All data restored');

  const galleryJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/modules/component_gallery.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/app.js'), 'utf8');
  const settingsJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/modules/settings.js'), 'utf8');
  const swJs = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  const docMd = fs.readFileSync(path.join(ROOT, 'docs/DESIGN_SYSTEM.md'), 'utf8');

  assert.match(galleryJs, /renderComponentGallery/);
  assert.match(galleryJs, /maybeShowWhatsNewSheet/);
  assert.match(appJs, /#component-gallery/);
  assert.match(settingsJs, /set-accent-color/);
  assert.match(settingsJs, /set-calm-mode/);
  assert.ok(swJs.includes('/assets/js/core/i18n.js'));
  assert.ok(swJs.includes('/assets/js/modules/component_gallery.js'));

  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const [name, content] of [
    ['component_gallery.js', galleryJs],
    ['DESIGN_SYSTEM.md', docMd],
  ]) {
    assert.equal(emojiRegex.test(content), false, `Unexpected emoji in ${name}`);
    assert.equal(/https?:\/\/cdn\.|unpkg\.com|jsdelivr\.net/i.test(content), false, `Unexpected CDN in ${name}`);
  }
});
