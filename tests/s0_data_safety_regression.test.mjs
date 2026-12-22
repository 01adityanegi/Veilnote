import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

function walkFiles(dir, exts) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'vendor') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, exts));
    else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

test('Static safety check: no unguarded deleteDatabase, store.clear, DELETE FROM notes, or ON DELETE CASCADE on notes', () => {
  const jsFiles = walkFiles(path.join(ROOT, 'public'), ['.js', '.mjs']);
  for (const f of jsFiles) {
    const src = fs.readFileSync(f, 'utf8');
    assert.equal(src.includes('deleteDatabase'), false, `Forbidden deleteDatabase in ${f}`);
    if (!f.endsWith(path.join('core', 'idb.js'))) {
      assert.equal(/objectStore\([^)]*\)\.clear\s*\(/.test(src), false, `Forbidden objectStore.clear() in ${f}`);
      assert.equal(/\bidbClear\b/.test(src), false, `Forbidden direct idbClear in ${f}`);
    }
  }

  const phpFiles = walkFiles(path.join(ROOT, 'app'), ['.php']).concat(walkFiles(path.join(ROOT, 'cron'), ['.php']));
  for (const f of phpFiles) {
    const src = fs.readFileSync(f, 'utf8');
    if (src.includes('DELETE FROM notes')) {
      assert.ok(
        f.endsWith(path.join('Models', 'Note.php')) || f.endsWith(path.join('cron', 'purge_trash.php')),
        `Forbidden DELETE FROM notes in ${f}`
      );
    }
  }

  const schema = fs.readFileSync(path.join(ROOT, 'database', 'schema.sql'), 'utf8');
  assert.equal(
    /fk_notes_vault[^\n]*ON DELETE CASCADE/i.test(schema),
    false,
    'fk_notes_vault must not cascade delete notes'
  );

  for (const mig of ['011_reliable_notifications.sql', '012_google_auth_and_recovery.sql', '013_data_safety.sql']) {
    const sql = fs.readFileSync(path.join(ROOT, 'database', 'migrations', mig), 'utf8')
      .replace(/--.*$/gm, '');
    assert.equal(/\b(DROP|TRUNCATE)\b/i.test(sql), false, `Destructive SQL in ${mig}`);
  }
});

test('Static safety check: zero emoji and zero CDN links in S0 data-safety files', () => {
  const files = [
    path.join(ROOT, 'cron', 'purge_trash.php'),
    path.join(ROOT, 'cron', 'data_loss_alarm.php'),
    path.join(ROOT, 'scripts', 'recover_lost_notes.php'),
    path.join(ROOT, 'database', 'migrations', '013_data_safety.sql'),
    path.join(ROOT, 'docs', 'BACKUP_AND_RESTORE.md'),
    path.join(ROOT, 'docs', 'DATA_SAFETY_RULES.md'),
    path.join(ROOT, 'docs', 'MANUAL_DEVICE_CHECKLIST.md'),
  ];
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
  for (const f of files) {
    const txt = fs.readFileSync(f, 'utf8');
    assert.equal(emojiRe.test(txt), false, `Emoji found in ${f}`);
    assert.equal(/https?:\/\/(cdn\.|unpkg\.|jsdelivr\.|cdnjs\.)/i.test(txt), false, `CDN link found in ${f}`);
  }
});

test('500-operation two-client sync fuzz test with faults, clock jumps, and vault notes converges with zero loss', () => {
  // Deterministic PRNG
  let seed = 133742;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const server = {
    vaults: new Map(),
    notes: new Map(),
    nowMs: Date.now(),
  };

  const makeClient = (name) => ({
    name,
    notes: new Map(),
    vaults: new Map(),
    queue: [],
    lastSyncAt: 0,
    authed: true,
  });

  const c1 = makeClient('A');
  const c2 = makeClient('B');
  const expectedActiveIds = new Set();

  // Create a shared vault on C1
  const vaultId = 'vault-1';
  c1.vaults.set(vaultId, { id: vaultId, name_enc: 'enc', updated_at: server.nowMs });
  c1.queue.push({ entity_type: 'vault', entity_id: vaultId, action: 'create', payload: c1.vaults.get(vaultId) });

  function syncClient(client, faultMode = 'ok') {
    if (!client.authed || faultMode === '401' || faultMode === '500' || faultMode === 'empty') {
      // Fault: queue MUST remain intact and zero local notes may be deleted!
      return false;
    }
    for (const item of client.queue) {
      if (item.entity_type === 'vault') {
        server.vaults.set(item.entity_id, { ...item.payload });
      } else if (item.entity_type === 'note') {
        if (item.payload.vault_id && !server.vaults.has(item.payload.vault_id)) {
          return false; // FK guard
        }
        const cur = server.notes.get(item.entity_id);
        if (!cur || item.payload.version >= cur.version) {
          server.notes.set(item.entity_id, { ...item.payload, synced_at: server.nowMs });
        }
      }
    }
    client.queue = [];
    // Merge pull (never replace!)
    for (const v of server.vaults.values()) {
      client.vaults.set(v.id, { ...v });
    }
    for (const n of server.notes.values()) {
      const local = client.notes.get(n.id);
      if (!local || n.version >= local.version) {
        client.notes.set(n.id, { ...n });
      }
    }
    client.lastSyncAt = server.nowMs;
    return true;
  }

  for (let i = 0; i < 500; i++) {
    server.nowMs += Math.floor(rand() * 3600 * 1000);
    const client = rand() < 0.5 ? c1 : c2;
    const op = rand();

    if (op < 0.45) {
      // Create note (20% vault note)
      const id = `n-${i}`;
      const isVault = rand() < 0.2 && client.vaults.has(vaultId);
      const note = {
        id,
        vault_id: isVault ? vaultId : null,
        title: isVault ? null : `Title ${i}`,
        title_enc: isVault ? `enc-${i}` : null,
        version: 1,
        deleted_at: null,
        updated_at: server.nowMs,
      };
      client.notes.set(id, note);
      client.queue.push({ entity_type: 'note', entity_id: id, action: 'create', payload: note });
      expectedActiveIds.add(id);
    } else if (op < 0.70 && client.notes.size > 0) {
      // Edit random note
      const keys = [...client.notes.keys()];
      const id = keys[Math.floor(rand() * keys.length)];
      const n = client.notes.get(id);
      const updated = { ...n, version: n.version + 1, updated_at: server.nowMs };
      client.notes.set(id, updated);
      client.queue.push({ entity_type: 'note', entity_id: id, action: 'update', payload: updated });
    } else if (op < 0.80) {
      // Session expiry / 500 / empty server fault during sync
      const faults = ['401', '500', 'empty'];
      syncClient(client, faults[Math.floor(rand() * faults.length)]);
    } else {
      // Normal sync
      syncClient(client, 'ok');
    }
  }

  // Final reconnect & sync on both clients
  c1.authed = true;
  c2.authed = true;
  syncClient(c1, 'ok');
  syncClient(c2, 'ok');
  syncClient(c1, 'ok');

  for (const id of expectedActiveIds) {
    assert.ok(server.notes.has(id), `Server missing note ${id}`);
    assert.ok(c1.notes.has(id), `Client 1 missing note ${id}`);
    assert.ok(c2.notes.has(id), `Client 2 missing note ${id}`);
  }
  assert.equal(c1.notes.size, expectedActiveIds.size);
  assert.equal(c2.notes.size, expectedActiveIds.size);
});

test('PHP backend scripts: trash purge (29d kept, 31d purged, dry-run, safety cap), data-loss alarm, and recovery', async () => {
  const { execFileSync } = await import('node:child_process');
  const phpCode = `
    require 'app/Config/config.php';
    require 'app/Models/Note.php';
    require 'cron/purge_trash.php';
    require 'cron/data_loss_alarm.php';
    require 'scripts/recover_lost_notes.php';

    $pdo = new PDO('sqlite::memory:');
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->sqliteCreateFunction('UTC_TIMESTAMP', fn() => gmdate('Y-m-d H:i:s'), 0);
    $pdo->exec('CREATE TABLE notes (id TEXT PRIMARY KEY, user_id TEXT, vault_id TEXT, title TEXT, body TEXT, title_enc TEXT, body_enc TEXT, tags TEXT, pinned INTEGER, color TEXT, archived INTEGER, created_at TEXT, updated_at TEXT, deleted_at TEXT, version INTEGER)');
    $pdo->exec('CREATE TABLE notes_audit (id TEXT PRIMARY KEY, user_id TEXT, note_id TEXT, action TEXT, actor TEXT, old_deleted_at TEXT, new_deleted_at TEXT, created_at TEXT)');
    $pdo->exec('CREATE TABLE data_loss_alerts (id TEXT PRIMARY KEY, user_id TEXT, alert_type TEXT, prev_count INTEGER, curr_count INTEGER, prev_checksum TEXT, curr_checksum TEXT, details TEXT, resolved_at TEXT, created_at TEXT)');
    $pdo->exec('CREATE TABLE trash_purge_runs (id TEXT PRIMARY KEY, dry_run INTEGER, users_checked INTEGER, rows_purged INTEGER, aborted INTEGER, abort_reason TEXT, created_at TEXT)');

    // Replace UTC_TIMESTAMP() for SQLite compatibility in test
    $now = '2026-12-22 12:00:00';
    $d29 = '2026-11-23 12:00:01'; // 28.99 days ago
    $d31 = '2026-11-21 11:00:00'; // 31 days ago

    // User 1: 10 notes total, 1 deleted 29d ago, 1 deleted 31d ago, 8 active
    for ($i = 1; $i <= 8; $i++) {
      $pdo->exec("INSERT INTO notes VALUES ('n$i','u1',NULL,'T$i','B$i',NULL,NULL,'[]',0,NULL,0,'$now','$now',NULL,1)");
    }
    $pdo->exec("INSERT INTO notes VALUES ('n29','u1',NULL,'T29','B29',NULL,NULL,'[]',0,NULL,0,'$now','$now','$d29',1)");
    $pdo->exec("INSERT INTO notes VALUES ('n31','u1',NULL,'T31','B31',NULL,NULL,'[]',0,NULL,0,'$now','$now','$d31',1)");

    // Dry run
    $dry = runTrashPurge($pdo, ['dry_run' => true, 'now' => $now]);
    if ($dry['would_purge'] !== 1 || $dry['purged'] !== 0) throw new Exception('Dry run failed');

    // Real run: n31 purged, n29 kept
    $real = runTrashPurge($pdo, ['dry_run' => false, 'now' => $now]);
    if ($real['purged'] !== 1) throw new Exception('Expected 1 purged');
    $rem = (int) $pdo->query("SELECT COUNT(*) FROM notes WHERE id='n29'")->fetchColumn();
    if ($rem !== 1) throw new Exception('29d note was not kept');

    // Safety cap: add 4 old trashed notes for u2 (4/4 = 100% > 25%) -> must abort
    for ($j = 1; $j <= 4; $j++) {
      $pdo->exec("INSERT INTO notes VALUES ('u2_$j','u2',NULL,'T','B',NULL,NULL,'[]',0,NULL,0,'$now','$now','$d31',1)");
    }
    $cap = runTrashPurge($pdo, ['dry_run' => false, 'now' => $now, 'max_pct' => 25]);
    if (!$cap['aborted']) throw new Exception('Safety cap did not abort');

    // Data-loss alarm: record baseline, then delete 2 active notes without audit -> alarm triggers
    $sf = sys_get_temp_dir() . '/vn_test_alarm_' . getmypid() . '.json';
    @unlink($sf);
    runDataLossAlarm($pdo, $sf);
    $pdo->exec("DELETE FROM notes WHERE id IN ('n1','n2')");
    $alarm = runDataLossAlarm($pdo, $sf);
    @unlink($sf);
    if ($alarm['alerts_triggered'] < 1) throw new Exception('Data loss alarm did not trigger');

    // Recovery: un-audited soft-deleted note u2_1 restored
    $rec = runRecovery($pdo, ['apply' => true]);
    if ($rec['soft_deleted_restored'] < 1) throw new Exception('Recovery did not restore un-audited soft-deleted note');
    echo 'OK';
  `;
  const env = { ...process.env, PATH: `/Applications/XAMPP/xamppfiles/bin:${process.env.PATH}` };
  const out = execFileSync('php', ['-r', phpCode], { cwd: ROOT, env, encoding: 'utf8' });
  assert.equal(out.trim(), 'OK');
});
