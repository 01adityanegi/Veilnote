import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Phase 4: Every CRITICAL_OFFLINE_URLS file exists on disk and is precached in sw.js', async () => {
  const { CRITICAL_OFFLINE_URLS } = await import(path.join(ROOT, 'public/assets/js/core/offline.js'));
  const swText = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');

  assert.ok(CRITICAL_OFFLINE_URLS.length >= 20);
  for (const url of CRITICAL_OFFLINE_URLS) {
    assert.ok(swText.includes(`'${url}'`), `Missing in sw.js PRECACHE_URLS: ${url}`);
    if (url === '/') {
      assert.ok(fs.existsSync(path.join(ROOT, 'public/index.html')));
    } else {
      const rel = url.replace(/^\//, '');
      assert.ok(fs.existsSync(path.join(ROOT, 'public', rel)), `Missing file on disk: public/${rel}`);
    }
  }
});

test('Phase 4: Connection chip states and storage helpers work cleanly', async () => {
  const { getConnectionChipState, formatBytes } = await import(path.join(ROOT, 'public/assets/js/core/offline.js'));
  assert.equal(getConnectionChipState({ online: false }), 'Offline');
  assert.equal(getConnectionChipState({ online: true, paused: true }), 'Sync paused');
  assert.equal(getConnectionChipState({ online: true, syncing: true }), 'Syncing');
  assert.equal(getConnectionChipState({ online: true, pendingCount: 3 }), 'Syncing');
  assert.equal(getConnectionChipState({ online: true }), 'Online');
  assert.equal(formatBytes(1536), '1.5 KB');
});

test('Phase 4: Settings and app.js wire offline readiness, persistent storage, and zero emoji/CDN', () => {
  const settingsJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/modules/settings.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/app.js'), 'utf8');
  const offlineJs = fs.readFileSync(path.join(ROOT, 'public/assets/js/core/offline.js'), 'utf8');
  const docMd = fs.readFileSync(path.join(ROOT, 'docs/RECOVERY_AND_OFFLINE.md'), 'utf8');

  assert.match(settingsJs, /btn-offline-audit/);
  assert.match(settingsJs, /btn-safe-cleanup/);
  assert.match(appJs, /requestPersistentStorage/);
  assert.match(appJs, /Sync paused/);

  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const [name, content] of [
    ['offline.js', offlineJs],
    ['backup.js', fs.readFileSync(path.join(ROOT, 'public/assets/js/core/backup.js'), 'utf8')],
    ['recovery.js', fs.readFileSync(path.join(ROOT, 'public/assets/js/modules/recovery.js'), 'utf8')],
    ['RECOVERY_AND_OFFLINE.md', docMd],
  ]) {
    assert.equal(emojiRegex.test(content), false, `Unexpected emoji in ${name}`);
    assert.equal(/https?:\/\/cdn\.|unpkg\.com|jsdelivr\.net/i.test(content), false, `Unexpected CDN in ${name}`);
  }
});
