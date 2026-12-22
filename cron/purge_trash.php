<?php
declare(strict_types=1);

/**
 * Guarded 30-Day Trash Purge Cron Job
 * Usage: php cron/purge_trash.php [--dry-run] [--cap-per-run=50] [--max-pct=25] [--now=YYYY-MM-DDTHH:MM:SSZ]
 */

if (php_sapi_name() !== 'cli') {
    fwrite(STDERR, "CLI only.\n");
    exit(1);
}

require_once __DIR__ . '/../app/Config/config.php';
require_once __DIR__ . '/../app/Config/database.php';
require_once __DIR__ . '/../app/Models/Note.php';

function runTrashPurge(PDO $pdo, array $opts = []): array
{
    $dryRun = !empty($opts['dry_run']);
    $capPerRun = max(1, (int) ($opts['cap_per_run'] ?? 50));
    $maxPct = max(1, min(100, (int) ($opts['max_pct'] ?? 25)));
    $nowIso = isset($opts['now']) && is_string($opts['now']) && $opts['now'] !== ''
        ? $opts['now']
        : gmdate('Y-m-d H:i:s');

    $nowTs = strtotime($nowIso . (str_ends_with($nowIso, 'Z') ? '' : ' UTC'));
    if ($nowTs === false) {
        throw new InvalidArgumentException('Invalid reference timestamp for trash purge.');
    }
    $cutoffUtc = gmdate('Y-m-d H:i:s', $nowTs - (30 * 86400));
    if ($cutoffUtc === '' || strlen($cutoffUtc) !== 19) {
        throw new RuntimeException('Empty or invalid cutoff date; aborting purge.');
    }

    $usersStmt = $pdo->prepare(
        'SELECT DISTINCT user_id FROM notes WHERE deleted_at IS NOT NULL AND deleted_at < :cutoff'
    );
    $usersStmt->execute([':cutoff' => $cutoffUtc]);
    $userIds = $usersStmt->fetchAll(PDO::FETCH_COLUMN) ?: [];

    $totalCandidates = 0;
    $perUserCandidates = [];

    foreach ($userIds as $uid) {
        $totalStmt = $pdo->prepare('SELECT COUNT(*) FROM notes WHERE user_id = :uid');
        $totalStmt->execute([':uid' => $uid]);
        $userTotal = (int) $totalStmt->fetchColumn();

        $candStmt = $pdo->prepare(
            'SELECT id, deleted_at FROM notes
             WHERE user_id = :uid AND deleted_at IS NOT NULL AND deleted_at < :cutoff
             ORDER BY deleted_at ASC'
        );
        $candStmt->execute([':uid' => $uid, ':cutoff' => $cutoffUtc]);
        $cands = $candStmt->fetchAll() ?: [];

        $pct = $userTotal > 0 ? (count($cands) / $userTotal) * 100 : 0;
        if ($userTotal >= 4 && $pct > $maxPct) {
            $reason = "Safety cap exceeded for user {$uid}: " . count($cands) . "/{$userTotal} notes (" . round($pct, 1) . "%)";
            logPurgeRun($pdo, $dryRun, count($userIds), 0, true, $reason);
            recordPurgeAlert($pdo, (string) $uid, count($cands), $userTotal, $reason);
            return ['ok' => false, 'aborted' => true, 'reason' => $reason, 'purged' => 0, 'dry_run' => $dryRun];
        }

        $perUserCandidates[(string) $uid] = $cands;
        $totalCandidates += count($cands);
    }

    if ($totalCandidates > $capPerRun) {
        $reason = "Global per-run cap exceeded: {$totalCandidates} > {$capPerRun}";
        logPurgeRun($pdo, $dryRun, count($userIds), 0, true, $reason);
        recordPurgeAlert($pdo, null, $totalCandidates, $capPerRun, $reason);
        return ['ok' => false, 'aborted' => true, 'reason' => $reason, 'purged' => 0, 'dry_run' => $dryRun];
    }

    if ($dryRun) {
        logPurgeRun($pdo, true, count($userIds), 0, false, null);
        return ['ok' => true, 'aborted' => false, 'dry_run' => true, 'would_purge' => $totalCandidates, 'purged' => 0];
    }

    $purged = 0;
    $pdo->beginTransaction();
    try {
        foreach ($perUserCandidates as $uid => $cands) {
            foreach ($cands as $row) {
                if (Note::purge($pdo, $uid, (string) $row['id'], 'cron:purge_trash')) {
                    $purged++;
                }
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    logPurgeRun($pdo, false, count($userIds), $purged, false, null);
    return ['ok' => true, 'aborted' => false, 'dry_run' => false, 'purged' => $purged];
}

function logPurgeRun(PDO $pdo, bool $dryRun, int $usersChecked, int $rowsPurged, bool $aborted, ?string $reason): void
{
    try {
        $pdo->prepare(
            'INSERT INTO trash_purge_runs (id, dry_run, users_checked, rows_purged, aborted, abort_reason, created_at)
             VALUES (:id, :dry, :uc, :rp, :ab, :ar, UTC_TIMESTAMP())'
        )->execute([
            ':id' => generateUuidV4(),
            ':dry' => $dryRun ? 1 : 0,
            ':uc' => $usersChecked,
            ':rp' => $rowsPurged,
            ':ab' => $aborted ? 1 : 0,
            ':ar' => $reason !== null ? substr($reason, 0, 255) : null,
        ]);
    } catch (Throwable) {
        // Non-fatal if table not present
    }
}

function recordPurgeAlert(PDO $pdo, ?string $userId, int $candCount, int $limitOrTotal, string $details): void
{
    try {
        $pdo->prepare(
            'INSERT INTO data_loss_alerts (id, user_id, alert_type, prev_count, curr_count, details, created_at)
             VALUES (:id, :uid, :type, :prev, :curr, :det, UTC_TIMESTAMP())'
        )->execute([
            ':id' => generateUuidV4(),
            ':uid' => $userId,
            ':type' => 'trash_purge_cap_abort',
            ':prev' => $limitOrTotal,
            ':curr' => $candCount,
            ':det' => $details,
        ]);
    } catch (Throwable) {
        // Non-fatal
    }
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    $dryRun = in_array('--dry-run', $argv, true);
    $cap = 50;
    $maxPct = 25;
    $now = null;
    foreach ($argv as $arg) {
        if (str_starts_with($arg, '--cap-per-run=')) {
            $cap = (int) substr($arg, 14);
        } elseif (str_starts_with($arg, '--max-pct=')) {
            $maxPct = (int) substr($arg, 10);
        } elseif (str_starts_with($arg, '--now=')) {
            $now = substr($arg, 6);
        }
    }
    try {
        $pdo = Database::getConnection();
        $res = runTrashPurge($pdo, [
            'dry_run' => $dryRun,
            'cap_per_run' => $cap,
            'max_pct' => $maxPct,
            'now' => $now,
        ]);
        echo json_encode($res) . "\n";
        exit($res['ok'] ? 0 : 2);
    } catch (Throwable $e) {
        fwrite(STDERR, 'Purge error: ' . $e->getMessage() . "\n");
        exit(1);
    }
}
