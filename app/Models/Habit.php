<?php
declare(strict_types=1);

final class Habit
{
    public static function listByUser(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare(
            'SELECT id, user_id, vault_id, name, name_enc, description, description_enc, color, icon,
                    frequency_type, frequency_config, target_count, start_date, end_date,
                    freeze_allowance, archived, created_at, updated_at, deleted_at, version
             FROM habits
             WHERE user_id = :user_id AND deleted_at IS NULL
             ORDER BY created_at ASC'
        );
        $stmt->execute([':user_id' => $userId]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['frequency_config'] = $r['frequency_config'] ? json_decode((string) $r['frequency_config'], true) : [];
            $r['target_count'] = (int) $r['target_count'];
            $r['freeze_allowance'] = (int) $r['freeze_allowance'];
            $r['archived'] = (int) $r['archived'];
            $r['version'] = (int) $r['version'];
        }
        return $rows;
    }

    public static function upsert(PDO $pdo, string $userId, array $data): array
    {
        $id = !empty($data['id']) ? (string) $data['id'] : generateUuidV4();
        $vaultId = !empty($data['vault_id']) ? (string) $data['vault_id'] : null;
        $config = json_encode($data['frequency_config'] ?? ['days' => [0, 1, 2, 3, 4, 5, 6]]);

        $check = $pdo->prepare('SELECT id FROM habits WHERE id = :id AND user_id = :user_id LIMIT 1');
        $check->execute([':id' => $id, ':user_id' => $userId]);
        $exists = (bool) $check->fetch();

        if (!$exists) {
            $stmt = $pdo->prepare(
                'INSERT INTO habits
                    (id, user_id, vault_id, name, name_enc, description, description_enc, color, icon,
                     frequency_type, frequency_config, target_count, start_date, end_date, freeze_allowance,
                     archived, created_at, updated_at, version)
                 VALUES
                    (:id, :user_id, :vault_id, :name, :name_enc, :desc, :desc_enc, :color, :icon,
                     :freq_type, :freq_cfg, :target, :start_date, :end_date, :freeze, 0, NOW(), NOW(), 1)'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $userId,
                ':vault_id' => $vaultId,
                ':name' => $vaultId ? null : ($data['name'] ?? 'Habit'),
                ':name_enc' => $vaultId ? ($data['name_enc'] ?? null) : null,
                ':desc' => $vaultId ? null : ($data['description'] ?? ''),
                ':desc_enc' => $vaultId ? ($data['description_enc'] ?? null) : null,
                ':color' => $data['color'] ?? 'sage',
                ':icon' => $data['icon'] ?? 'flame',
                ':freq_type' => $data['frequency_type'] ?? 'daily',
                ':freq_cfg' => $config,
                ':target' => max(1, (int) ($data['target_count'] ?? 1)),
                ':start_date' => $data['start_date'] ?? gmdate('Y-m-d'),
                ':end_date' => $data['end_date'] ?? null,
                ':freeze' => (int) ($data['freeze_allowance'] ?? 2),
            ]);
        } else {
            $stmt = $pdo->prepare(
                'UPDATE habits
                 SET name = :name, name_enc = :name_enc, description = :desc, description_enc = :desc_enc,
                     color = :color, icon = :icon, frequency_type = :freq_type, frequency_config = :freq_cfg,
                     target_count = :target, end_date = :end_date, freeze_allowance = :freeze,
                     archived = :archived, deleted_at = :deleted_at, version = version + 1, updated_at = NOW()
                 WHERE id = :id AND user_id = :user_id'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $userId,
                ':name' => $vaultId ? null : ($data['name'] ?? 'Habit'),
                ':name_enc' => $vaultId ? ($data['name_enc'] ?? null) : null,
                ':desc' => $vaultId ? null : ($data['description'] ?? ''),
                ':desc_enc' => $vaultId ? ($data['description_enc'] ?? null) : null,
                ':color' => $data['color'] ?? 'sage',
                ':icon' => $data['icon'] ?? 'flame',
                ':freq_type' => $data['frequency_type'] ?? 'daily',
                ':freq_cfg' => $config,
                ':target' => max(1, (int) ($data['target_count'] ?? 1)),
                ':end_date' => $data['end_date'] ?? null,
                ':freeze' => (int) ($data['freeze_allowance'] ?? 2),
                ':archived' => !empty($data['archived']) ? 1 : 0,
                ':deleted_at' => $data['deleted_at'] ?? null,
            ]);
        }

        $out = $pdo->prepare('SELECT * FROM habits WHERE id = :id AND user_id = :user_id LIMIT 1');
        $out->execute([':id' => $id, ':user_id' => $userId]);
        return $out->fetch() ?: [];
    }

    public static function logDay(PDO $pdo, string $userId, string $habitId, array $data): array
    {
        $logDate = (string) ($data['log_date'] ?? gmdate('Y-m-d'));
        $id = !empty($data['id']) ? (string) $data['id'] : generateUuidV4();
        $status = in_array($data['status'] ?? 'done', ['done', 'skipped', 'frozen'], true)
            ? $data['status']
            : 'done';

        $stmt = $pdo->prepare(
            'INSERT INTO habit_logs (id, habit_id, user_id, log_date, count, status, note, note_enc, created_at, updated_at, version)
             VALUES (:id, :habit_id, :user_id, :log_date, :count, :status, :note, :note_enc, NOW(), NOW(), 1)
             ON DUPLICATE KEY UPDATE
                count = VALUES(count), status = VALUES(status), note = VALUES(note),
                note_enc = VALUES(note_enc), version = version + 1, updated_at = NOW()'
        );
        $stmt->execute([
            ':id' => $id,
            ':habit_id' => $habitId,
            ':user_id' => $userId,
            ':log_date' => $logDate,
            ':count' => max(0, (int) ($data['count'] ?? 1)),
            ':status' => $status,
            ':note' => $data['note'] ?? null,
            ':note_enc' => $data['note_enc'] ?? null,
        ]);

        $sel = $pdo->prepare('SELECT * FROM habit_logs WHERE habit_id = :habit_id AND log_date = :log_date LIMIT 1');
        $sel->execute([':habit_id' => $habitId, ':log_date' => $logDate]);
        return $sel->fetch() ?: [];
    }
}
