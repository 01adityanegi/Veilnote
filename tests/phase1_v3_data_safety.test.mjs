import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('Additive migrations 011 and 012 contain zero destructive SQL', () => {
  const destructiveRe = /\b(DROP\s+TABLE|DROP\s+COLUMN|TRUNCATE\s+TABLE|RENAME\s+(?:TABLE|COLUMN)|DELETE\s+FROM)\b/i;
  for (const name of ['011_reliable_notifications.sql', '012_google_auth_and_recovery.sql']) {
    const sql = fs.readFileSync(path.join(ROOT, 'database', 'migrations', name), 'utf8');
    assert.equal(destructiveRe.test(sql), false, `Destructive SQL detected in ${name}`);
  }
});

test('Migration 012 rollback drops only new v3 tables', () => {
  const rb = fs.readFileSync(path.join(ROOT, 'database', 'migrations', '012_rollback.sql'), 'utf8');
  for (const tbl of ['auth_identities', 'oauth_states', 'login_events', 'vault_recovery_keys', 'device_sessions']) {
    assert.ok(rb.includes(tbl), `Rollback missing ${tbl}`);
  }
  for (const protectedTbl of ['users', 'notes', 'vaults', 'tasks', 'habits', 'boards']) {
    assert.equal(new RegExp(`DROP\\s+TABLE[^;]*\\b${protectedTbl}\\b`, 'i').test(rb), false);
  }
});

test('Backup script and legacy fixture seeder exist and verify row counts/checksums', () => {
  const backup = fs.readFileSync(path.join(ROOT, 'scripts', 'backup_and_verify.sh'), 'utf8');
  assert.ok(backup.includes('mysqldump'));
  assert.ok(backup.includes('SCRATCH_DB'));
  assert.ok(backup.includes('Row count mismatch'));

  const fixture = fs.readFileSync(path.join(ROOT, 'database', 'seed_legacy_fixture.php'), 'utf8');
  assert.ok(fixture.includes('computeTableChecksums'));
  assert.ok(fixture.includes('sha256'));
});

test('IndexedDB v4 upgrade is additive with 30-day snapshot restore and SW preserves user caches', () => {
  const idb = fs.readFileSync(path.join(ROOT, 'public', 'assets', 'js', 'core', 'idb.js'), 'utf8');
  assert.ok(idb.includes('DB_VERSION = 4'));
  assert.ok(idb.includes('pre_upgrade_snapshots'));
  assert.ok(idb.includes('restorePreUpgradeSnapshot'));
  assert.equal(idb.includes('deleteObjectStore'), false);

  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert.ok(sw.includes("k.startsWith('veilnote-v')"));
});

test('Phase 1 safety net files contain zero emoji and zero CDNs', () => {
  const files = [
    path.join(ROOT, 'scripts', 'backup_and_verify.sh'),
    path.join(ROOT, 'database', 'seed_legacy_fixture.php'),
    path.join(ROOT, 'database', 'migrations', '012_google_auth_and_recovery.sql'),
    path.join(ROOT, 'database', 'migrations', '012_rollback.sql'),
    path.join(ROOT, 'public', 'assets', 'js', 'core', 'idb.js'),
  ];
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const cdnRe = /https?:\/\/(cdn\.|fonts\.googleapis|unpkg|jsdelivr|cdnjs)/i;
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    assert.equal(emojiRe.test(text), false, `Emoji found in ${f}`);
    assert.equal(cdnRe.test(text), false, `CDN found in ${f}`);
  }
});
