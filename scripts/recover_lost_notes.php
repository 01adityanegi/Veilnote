<?php
declare(strict_types=1);

/**
 * Veilnote Lost-Notes Recovery Script (Dry-run by default)
 *
 * Usage:
 *   php scripts/recover_lost_notes.php --dry-run [--backup-db=veilnote_backup_scratch]
 *   php scripts/recover_lost_notes.php --apply   [--backup-db=veilnote_backup_scratch]
 *
 * - Restores soft-deleted notes (deleted_at IS NOT NULL) that have no user-confirmed delete in notes_audit.
 * - If --backup-db is provided, diffs notes present in backup_db.notes but missing from live notes,
 *   and re-inserts them with original IDs and timestamps (vault notes remain ciphertext-only).
 */

if (php_sapi_name() !== 'cli') {
    fwrite(STDERR, "CLI only.\n");
    exit(1);
}

require_once __DIR__ . '/../app/Config/config.php';
require_once __DIR__ . '/../app/Config/database.php';
require_once __DIR__ . '/../app/Models/Note.php';

function runRecovery(PDO $pdo, array $opts = []): array
{
    $apply = !empty($opts['apply']);
    $backupDb = isset($opts['backup_db']) && is_string($opts['backup_db'])
        ? preg_replace('/[^a-zA-Z0-9_]/', '', $opts['backup_db'])
        : '';

    $report = [
        'mode' => $apply ? 'apply' : 'dry_run',
        'soft_deleted_candidates' => 0,
        'soft_deleted_restored' => 0,
        'backup_missing_candidates' => 0,
        'backup_missing_restored' => 0,
        'vault_notes_restored' => 0,
        'affected_users' => [],
    ];

    $affectedUsers = [];

    // 1. Find soft-deleted notes without an explicit user-confirmed soft_delete audit entry
    $hasAudit = false;
    try {
        $pdo->query('SELECT 1 FROM notes_audit LIMIT 1');
        $hasAudit = true;
    } catch (Throwable) {
        $hasAudit = false;
    }

    if ($hasAudit) {
        $sql = "SELECT n.id, n.user_id, n.vault_id, n.deleted_at
                FROM notes n
                LEFT JOIN notes_audit a
                  ON a.note_id = n.id AND a.action = 'soft_delete' AND a.actor IN ('api', 'user')
                WHERE n.deleted_at IS NOT NULL AND a.id IS NULL";
    } else {
        $sql = "SELECT id, user_id, vault_id, deleted_at FROM notes WHERE deleted_at IS NOT NULL";
    }

    $softRows = $pdo->query($sql)->fetchAll() ?: [];
    $report['soft_deleted_candidates'] = count($softRows);

    foreach ($softRows as $r) {
        $affectedUsers[(string) $r['user_id']] = true;
    }

    // 2. Diff against backup database if provided
    $missingFromLive = [];
    if ($backupDb !== '') {
        $diffSql = "SELECT b.*
                    FROM `{$backupDb}`.`notes` b
                    LEFT JOIN `notes` l ON l.id = b.id
                    WHERE l.id IS NULL";
        $missingFromLive = $pdo->query($diffSql)->fetchAll() ?: [];
        $report['backup_missing_candidates'] = count($missingFromLive);
        foreach ($missingFromLive as $m) {
            $affectedUsers[(string) $m['user_id']] = true;
        }
    }

    $report['affected_users'] = array_keys($affectedUsers);

    if (!$apply) {
        return $report;
    }

    $pdo->beginTransaction();
    try {
        // Restore soft-deleted notes
        $upd = $pdo->prepare(
            'UPDATE notes SET deleted_at = NULL, version = version + 1, updated_at = UTC_TIMESTAMP()
             WHERE id = :id AND user_id = :uid AND deleted_at IS NOT NULL'
        );
        foreach ($softRows as $r) {
            $upd->execute([':id' => $r['id'], ':uid' => $r['user_id']]);
            if ($upd->rowCount() > 0) {
                $report['soft_deleted_restored']++;
                if (!empty($r['vault_id'])) {
                    $report['vault_notes_restored']++;
                }
                Note::recordAudit($pdo, (string) $r['user_id'], (string) $r['id'], 'restore', 'recovery:batch', (string) $r['deleted_at'], null);
            }
        }

        // Re-insert notes missing from live table (preserving original IDs, timestamps, and ciphertext)
        if ($missingFromLive !== []) {
            $ins = $pdo->prepare(
                'INSERT INTO notes
                    (id, user_id, vault_id, title, body, title_enc, body_enc, tags, pinned, color, archived, created_at, updated_at, deleted_at, version)
                 VALUES
                    (:id, :uid, :vid, :title, :body, :tenc, :benc, :tags, :pinned, :color, :arch, :cat, :uat, NULL, :ver)'
            );
            foreach ($missingFromLive as $m) {
                $ins->execute([
                    ':id' => $m['id'],
                    ':uid' => $m['user_id'],
                    ':vid' => $m['vault_id'],
                    ':title' => $m['vault_id'] ? null : $m['title'],
                    ':body' => $m['vault_id'] ? null : $m['body'],
                    ':tenc' => $m['vault_id'] ? $m['title_enc'] : null,
                    ':benc' => $m['vault_id'] ? $m['body_enc'] : null,
                    ':tags' => $m['tags'],
                    ':pinned' => $m['pinned'],
                    ':color' => $m['color'],
                    ':arch' => $m['archived'],
                    ':cat' => $m['created_at'],
                    ':uat' => $m['updated_at'],
                    ':ver' => max(1, (int) $m['version']),
                ]);
                $report['backup_missing_restored']++;
                if (!empty($m['vault_id'])) {
                    $report['vault_notes_restored']++;
                }
                Note::recordAudit($pdo, (string) $m['user_id'], (string) $m['id'], 'restore', 'recovery:backup_diff', null, null);
            }
        }

        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    return $report;
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    $apply = in_array('--apply', $argv, true);
    $backupDb = '';
    foreach ($argv as $arg) {
        if (str_starts_with($arg, '--backup-db=')) {
            $backupDb = substr($arg, 12);
        }
    }
    try {
        $pdo = Database::getConnection();
        $res = runRecovery($pdo, ['apply' => $apply, 'backup_db' => $backupDb]);
        echo json_encode($res, JSON_PRETTY_PRINT) . "\n";
        exit(0);
    } catch (Throwable $e) {
        fwrite(STDERR, 'Recovery error: ' . $e->getMessage() . "\n");
        exit(1);
    }
}
