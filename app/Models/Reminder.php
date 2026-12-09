<?php
declare(strict_types=1);

final class Reminder
{
    public static function listByUser(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare(
            'SELECT id, user_id, vault_id, target_type, target_id, remind_at, timezone, repeat_rule,
                    sound_id, vibrate, message, message_enc, snoozed_until, status, created_at, updated_at, version
             FROM reminders
             WHERE user_id = :user_id
             ORDER BY remind_at ASC'
        );
        $stmt->execute([':user_id' => $userId]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['vibrate'] = (int) $r['vibrate'];
            $r['version'] = (int) $r['version'];
        }
        return $rows;
    }

    public static function findForUser(PDO $pdo, string $userId, string $id): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, user_id, vault_id, target_type, target_id, remind_at, timezone, repeat_rule,
                    sound_id, vibrate, message, message_enc, snoozed_until, status, created_at, updated_at, version
             FROM reminders WHERE id = :id AND user_id = :user_id LIMIT 1'
        );
        $stmt->execute([':id' => $id, ':user_id' => $userId]);
        $row = $stmt->fetch();
        if (!$row) return null;
        $row['vibrate'] = (int) $row['vibrate'];
        $row['version'] = (int) $row['version'];
        return $row;
    }

    public static function upsert(PDO $pdo, string $userId, array $data): array
    {
        $id = !empty($data['id']) ? (string) $data['id'] : generateUuidV4();
        $existing = self::findForUser($pdo, $userId, $id);
        $vaultId = !empty($data['vault_id']) ? (string) $data['vault_id'] : null;

        if (!$existing) {
            $stmt = $pdo->prepare(
                'INSERT INTO reminders
                    (id, user_id, vault_id, target_type, target_id, remind_at, timezone, repeat_rule,
                     sound_id, vibrate, message, message_enc, snoozed_until, status, created_at, updated_at, version)
                 VALUES
                    (:id, :user_id, :vault_id, :target_type, :target_id, :remind_at, :timezone, :repeat_rule,
                     :sound_id, :vibrate, :message, :message_enc, :snoozed_until, :status, NOW(), NOW(), 1)'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $userId,
                ':vault_id' => $vaultId,
                ':target_type' => $data['target_type'] ?? 'note',
                ':target_id' => $data['target_id'] ?? $id,
                ':remind_at' => $data['remind_at'],
                ':timezone' => $data['timezone'] ?? 'UTC',
                ':repeat_rule' => $data['repeat_rule'] ?? 'none',
                ':sound_id' => $data['sound_id'] ?? 'chime',
                ':vibrate' => array_key_exists('vibrate', $data) ? (!empty($data['vibrate']) ? 1 : 0) : 1,
                ':message' => $vaultId ? null : ($data['message'] ?? ''),
                ':message_enc' => $vaultId ? ($data['message_enc'] ?? null) : null,
                ':snoozed_until' => $data['snoozed_until'] ?? null,
                ':status' => $data['status'] ?? 'scheduled',
            ]);
        } else {
            $stmt = $pdo->prepare(
                'UPDATE reminders
                 SET remind_at = :remind_at,
                     timezone = :timezone,
                     repeat_rule = :repeat_rule,
                     sound_id = :sound_id,
                     vibrate = :vibrate,
                     message = :message,
                     message_enc = :message_enc,
                     snoozed_until = :snoozed_until,
                     status = :status,
                     version = version + 1,
                     updated_at = NOW()
                 WHERE id = :id AND user_id = :user_id'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $userId,
                ':remind_at' => $data['remind_at'] ?? $existing['remind_at'],
                ':timezone' => $data['timezone'] ?? $existing['timezone'],
                ':repeat_rule' => $data['repeat_rule'] ?? $existing['repeat_rule'],
                ':sound_id' => $data['sound_id'] ?? $existing['sound_id'],
                ':vibrate' => array_key_exists('vibrate', $data) ? (!empty($data['vibrate']) ? 1 : 0) : $existing['vibrate'],
                ':message' => $vaultId ? null : ($data['message'] ?? $existing['message']),
                ':message_enc' => $vaultId ? ($data['message_enc'] ?? $existing['message_enc']) : null,
                ':snoozed_until' => array_key_exists('snoozed_until', $data) ? $data['snoozed_until'] : $existing['snoozed_until'],
                ':status' => $data['status'] ?? $existing['status'],
            ]);
        }

        return self::findForUser($pdo, $userId, $id) ?? [];
    }

    public static function deleteForUser(PDO $pdo, string $userId, string $id): bool
    {
        $stmt = $pdo->prepare('DELETE FROM reminders WHERE id = :id AND user_id = :user_id');
        $stmt->execute([':id' => $id, ':user_id' => $userId]);
        return $stmt->rowCount() > 0;
    }
}
