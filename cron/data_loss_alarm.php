<?php
declare(strict_types=1);

/**
 * Veilnote Daily Data-Loss Alarm Cron Job
 * Compares each user's current active note count & checksum against their previous
 * recorded snapshot (allowing for user-confirmed deletions in notes_audit).
 * Writes an alert to data_loss_alerts on unexpected drops (never includes note content).
 *
 * Usage: php cron/data_loss_alarm.php [--state-file=/tmp/veilnote_daily_counts.json]
 */

if (php_sapi_name() !== 'cli') {
    fwrite(STDERR, "CLI only.\n");
    exit(1);
}

require_once __DIR__ . '/../app/Config/config.php';
require_once __DIR__ . '/../app/Config/database.php';

function runDataLossAlarm(PDO $pdo, string $stateFile): array
{
    $prev = [];
    if (is_file($stateFile)) {
        $raw = json_decode((string) file_get_contents($stateFile), true);
        if (is_array($raw)) {
            $prev = $raw;
        }
    }

    $stmt = $pdo->query(
        'SELECT user_id, COUNT(*) AS cnt
         FROM notes
         WHERE deleted_at IS NULL
         GROUP BY user_id'
    );
    $rows = $stmt->fetchAll() ?: [];

    $curr = [];
    $alertsTriggered = 0;

    foreach ($rows as $row) {
        $uid = (string) $row['user_id'];
        $cnt = (int) $row['cnt'];

        $idStmt = $pdo->prepare(
            'SELECT id, version FROM notes WHERE user_id = :uid AND deleted_at IS NULL ORDER BY id ASC'
        );
        $idStmt->execute([':uid' => $uid]);
        $parts = [];
        foreach ($idStmt->fetchAll() ?: [] as $n) {
            $parts[] = $n['id'] . ':' . $n['version'];
        }
        $checksum = hash('sha256', implode('|', $parts));
        $curr[$uid] = ['count' => $cnt, 'checksum' => $checksum, 'at' => gmdate('Y-m-d H:i:s')];

        if (isset($prev[$uid])) {
            $prevCount = (int) ($prev[$uid]['count'] ?? 0);
            $prevCheck = (string) ($prev[$uid]['checksum'] ?? '');
            $sinceAt = (string) ($prev[$uid]['at'] ?? gmdate('Y-m-d H:i:s', time() - 86400));

            if ($cnt < $prevCount) {
                $drop = $prevCount - $cnt;
                // Check how many deletions were user-confirmed since last snapshot
                $confirmed = 0;
                try {
                    $audStmt = $pdo->prepare(
                        "SELECT COUNT(DISTINCT note_id) FROM notes_audit
                         WHERE user_id = :uid AND action IN ('soft_delete', 'hard_delete')
                           AND actor IN ('api', 'user', 'cron:purge_trash')
                           AND created_at >= :since"
                    );
                    $audStmt->execute([':uid' => $uid, ':since' => $sinceAt]);
                    $confirmed = (int) $audStmt->fetchColumn();
                } catch (Throwable) {
                    $confirmed = 0;
                }

                if ($drop > $confirmed) {
                    $alertsTriggered++;
                    $pdo->prepare(
                        'INSERT INTO data_loss_alerts (id, user_id, alert_type, prev_count, curr_count, prev_checksum, curr_checksum, details, created_at)
                         VALUES (:id, :uid, :type, :pc, :cc, :pchk, :cchk, :det, UTC_TIMESTAMP())'
                    )->execute([
                        ':id' => generateUuidV4(),
                        ':uid' => $uid,
                        ':type' => 'unexpected_note_drop',
                        ':pc' => $prevCount,
                        ':cc' => $cnt,
                        ':pchk' => $prevCheck,
                        ':cchk' => $checksum,
                        ':det' => "Unexplained drop of " . ($drop - $confirmed) . " note(s)",
                    ]);
                }
            }
        }
    }

    // Also alert if a user who previously had notes now has 0
    foreach ($prev as $uid => $info) {
        if (!isset($curr[$uid]) && (int) ($info['count'] ?? 0) > 0) {
            $alertsTriggered++;
            $pdo->prepare(
                'INSERT INTO data_loss_alerts (id, user_id, alert_type, prev_count, curr_count, prev_checksum, curr_checksum, details, created_at)
                 VALUES (:id, :uid, :type, :pc, 0, :pchk, NULL, :det, UTC_TIMESTAMP())'
            )->execute([
                ':id' => generateUuidV4(),
                ':uid' => $uid,
                ':type' => 'unexpected_note_drop_to_zero',
                ':pc' => (int) $info['count'],
                ':pchk' => (string) ($info['checksum'] ?? ''),
                ':det' => 'User active note count dropped to 0',
            ]);
        }
    }

    file_put_contents($stateFile, json_encode($curr, JSON_PRETTY_PRINT));
    return ['users_checked' => count($curr), 'alerts_triggered' => $alertsTriggered];
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    $stateFile = sys_get_temp_dir() . '/veilnote_daily_counts.json';
    foreach ($argv as $arg) {
        if (str_starts_with($arg, '--state-file=')) {
            $stateFile = substr($arg, 13);
        }
    }
    try {
        $pdo = Database::getConnection();
        $res = runDataLossAlarm($pdo, $stateFile);
        echo json_encode($res) . "\n";
        exit(0);
    } catch (Throwable $e) {
        fwrite(STDERR, 'Data-loss alarm error: ' . $e->getMessage() . "\n");
        exit(1);
    }
}
