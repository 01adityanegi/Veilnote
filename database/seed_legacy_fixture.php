<?php
declare(strict_types=1);

/**
 * Legacy Fixture Seeder & Pre/Post-Upgrade Checksum Verifier
 * Mimics real pre-v3 users (password-only accounts, encrypted vaults,
 * long habit streaks, boards, share_grants, points_ledger, push_subscriptions).
 * Usage:
 *   php database/seed_legacy_fixture.php seed
 *   php database/seed_legacy_fixture.php checksum
 */

if (php_sapi_name() !== 'cli') {
    fwrite(STDERR, "CLI only.\n");
    exit(1);
}

require_once __DIR__ . '/../app/Config/config.php';
require_once __DIR__ . '/../app/Config/database.php';

$cmd = $argv[1] ?? 'checksum';
$pdo = Database::getConnection();

function computeTableChecksums(PDO $pdo): array
{
    $tables = ['users', 'vaults', 'notes', 'tasks', 'habits', 'habit_logs', 'boards', 'points_ledger', 'push_subscriptions'];
    $report = [];
    foreach ($tables as $t) {
        $count = (int) $pdo->query("SELECT COUNT(*) FROM `{$t}`")->fetchColumn();
        $rows = $pdo->query("SELECT * FROM `{$t}` ORDER BY 1 ASC")->fetchAll(PDO::FETCH_ASSOC);
        $hash = hash('sha256', json_encode($rows, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        $report[$t] = ['count' => $count, 'sha256' => $hash];
    }
    return $report;
}

if ($cmd === 'seed') {
    $pdo->beginTransaction();
    try {
        $userId = '11111111-1111-4111-8111-111111111111';
        $vaultId = '22222222-2222-4222-8222-222222222222';
        $noteId = '33333333-3333-4333-8333-333333333333';
        $vaultNoteId = '44444444-4444-4444-8444-444444444444';
        $habitId = '55555555-5555-4555-8555-555555555555';
        $boardId = '66666666-6666-4666-8666-666666666666';

        $pdo->prepare(
            'INSERT IGNORE INTO users (id, email, password_hash, created_at) VALUES (:id, :email, :hash, NOW())'
        )->execute([
            ':id' => $userId,
            ':email' => 'legacy.user@example.com',
            ':hash' => password_hash('LegacyPass123!', PASSWORD_BCRYPT),
        ]);

        $pdo->prepare(
            'INSERT IGNORE INTO vaults (id, user_id, name_enc, keyword_salt, keyword_verifier, kdf_params)
             VALUES (:id, :uid, :name, :salt, :ver, :kdf)'
        )->execute([
            ':id' => $vaultId,
            ':uid' => $userId,
            ':name' => 'enc:SafeFolder',
            ':salt' => 'aabbccddeeff00112233445566778899',
            ':ver' => 'enc:VEILNOTE_VERIFIER_V1',
            ':kdf' => json_encode(['iterations' => 200000, 'hash' => 'SHA-256']),
        ]);

        $pdo->prepare(
            'INSERT IGNORE INTO notes (id, user_id, vault_id, title, body, tags) VALUES (:id, :uid, NULL, :t, :b, :tags)'
        )->execute([
            ':id' => $noteId,
            ':uid' => $userId,
            ':t' => 'Legacy Public Note',
            ':b' => '<p>Preserved across v3 upgrade</p>',
            ':tags' => json_encode(['journal']),
        ]);

        $pdo->prepare(
            'INSERT IGNORE INTO notes (id, user_id, vault_id, title, body, title_enc, body_enc, tags) VALUES (:id, :uid, :vid, NULL, NULL, :te, :be, :tags)'
        )->execute([
            ':id' => $vaultNoteId,
            ':uid' => $userId,
            ':vid' => $vaultId,
            ':te' => 'enc:SecretTitle',
            ':be' => 'enc:SecretBody',
            ':tags' => json_encode([]),
        ]);

        $pdo->prepare(
            "INSERT IGNORE INTO habits (id, user_id, name, frequency_type, frequency_config, start_date)
             VALUES (:id, :uid, 'Morning Walk', 'daily', '{}', '2026-01-01')"
        )->execute([':id' => $habitId, ':uid' => $userId]);

        for ($d = 1; $d <= 15; $d++) {
            $date = sprintf('2026-01-%02d', $d);
            $pdo->prepare(
                "INSERT IGNORE INTO habit_logs (id, habit_id, user_id, log_date, status) VALUES (:id, :hid, :uid, :dt, 'done')"
            )->execute([
                ':id' => sprintf('77777777-7777-4777-8777-%012d', $d),
                ':hid' => $habitId,
                ':uid' => $userId,
                ':dt' => $date,
            ]);
        }

        $pdo->prepare(
            "INSERT IGNORE INTO boards (id, user_id, title, layers_json) VALUES (:id, :uid, 'Legacy Board', '[]')"
        )->execute([':id' => $boardId, ':uid' => $userId]);

        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

echo json_encode(computeTableChecksums($pdo), JSON_PRETTY_PRINT) . "\n";
