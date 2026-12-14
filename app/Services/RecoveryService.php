<?php
declare(strict_types=1);

/**
 * Veilnote Recovery, Checksum Verification, Vault Recovery Keys & Device Sessions Service
 */
final class RecoveryService
{
    public static function getSummary(PDO $pdo, string $userId): array
    {
        $counts = [
            'notes' => 0,
            'tasks' => 0,
            'reminders' => 0,
            'habits' => 0,
            'boards' => 0,
            'vaults' => 0,
        ];

        $parts = [];

        $queries = [
            'notes' => 'SELECT id, version FROM notes WHERE user_id = :uid AND deleted_at IS NULL ORDER BY id ASC',
            'tasks' => 'SELECT id, updated_at FROM tasks WHERE user_id = :uid ORDER BY id ASC',
            'reminders' => 'SELECT id, updated_at FROM reminders WHERE user_id = :uid ORDER BY id ASC',
            'habits' => 'SELECT id, updated_at FROM habits WHERE user_id = :uid ORDER BY id ASC',
            'boards' => 'SELECT id, updated_at FROM boards WHERE user_id = :uid AND deleted_at IS NULL ORDER BY id ASC',
            'vaults' => 'SELECT id, updated_at FROM vaults WHERE user_id = :uid ORDER BY id ASC',
        ];

        foreach ($queries as $entity => $sql) {
            try {
                $stmt = $pdo->prepare($sql);
                $stmt->execute([':uid' => $userId]);
                $rows = $stmt->fetchAll() ?: [];
                $counts[$entity] = count($rows);
                foreach ($rows as $row) {
                    $ver = (string) ($row['version'] ?? ($row['updated_at'] ?? ''));
                    $parts[] = $entity . ':' . (string) $row['id'] . ':' . $ver;
                }
            } catch (Throwable $e) {
                // Keep count 0 if optional table not present
            }
        }

        $checksum = hash('sha256', implode('|', $parts));

        return [
            'counts' => $counts,
            'checksum' => $checksum,
            'generated_at' => gmdate('Y-m-d\TH:i:s\Z'),
        ];
    }

    public static function listVaultRecoveryMeta(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare(
            'SELECT vault_id, wrapped_key_enc, key_version, created_at, rotated_at
             FROM vault_recovery_keys
             WHERE user_id = :uid
             ORDER BY created_at DESC'
        );
        $stmt->execute([':uid' => $userId]);
        return $stmt->fetchAll() ?: [];
    }

    public static function upsertVaultRecoveryKey(
        PDO $pdo,
        string $userId,
        string $vaultId,
        string $wrappedKeyEnc,
        int $keyVersion = 1
    ): array {
        $check = $pdo->prepare('SELECT id FROM vaults WHERE id = :vid AND user_id = :uid LIMIT 1');
        $check->execute([':vid' => $vaultId, ':uid' => $userId]);
        if (!$check->fetch()) {
            throw new RuntimeException('VAULT_NOT_FOUND');
        }

        $existing = $pdo->prepare('SELECT id FROM vault_recovery_keys WHERE vault_id = :vid AND user_id = :uid LIMIT 1');
        $existing->execute([':vid' => $vaultId, ':uid' => $userId]);
        $row = $existing->fetch();

        if ($row) {
            $upd = $pdo->prepare(
                'UPDATE vault_recovery_keys
                 SET wrapped_key_enc = :wk, key_version = :kv, rotated_at = NOW()
                 WHERE id = :id AND user_id = :uid'
            );
            $upd->execute([
                ':wk' => $wrappedKeyEnc,
                ':kv' => $keyVersion,
                ':id' => $row['id'],
                ':uid' => $userId,
            ]);
            return ['id' => $row['id'], 'vault_id' => $vaultId, 'key_version' => $keyVersion, 'rotated' => true];
        }

        $id = self::uuidV4();
        $ins = $pdo->prepare(
            'INSERT INTO vault_recovery_keys (id, vault_id, user_id, wrapped_key_enc, key_version, created_at)
             VALUES (:id, :vid, :uid, :wk, :kv, NOW())'
        );
        $ins->execute([
            ':id' => $id,
            ':vid' => $vaultId,
            ':uid' => $userId,
            ':wk' => $wrappedKeyEnc,
            ':kv' => $keyVersion,
        ]);

        return ['id' => $id, 'vault_id' => $vaultId, 'key_version' => $keyVersion, 'rotated' => false];
    }

    public static function listDevices(PDO $pdo, string $userId, ?string $currentSessionId = null): array
    {
        $stmt = $pdo->prepare(
            'SELECT id, device_name, ua_family, last_active_at, revoked_at, created_at
             FROM device_sessions
             WHERE user_id = :uid AND revoked_at IS NULL
             ORDER BY last_active_at DESC'
        );
        $stmt->execute([':uid' => $userId]);
        $rows = $stmt->fetchAll() ?: [];
        foreach ($rows as &$r) {
            $r['is_current'] = $currentSessionId !== null && $r['id'] === $currentSessionId;
        }
        return $rows;
    }

    public static function registerOrTouchDevice(PDO $pdo, string $userId, string $deviceId, string $deviceName, string $uaFamily): void
    {
        $safeId = substr(preg_replace('/[^a-zA-Z0-9_-]/', '', $deviceId), 0, 36);
        if ($safeId === '') {
            return;
        }
        $safeName = substr(trim($deviceName) ?: 'Browser', 0, 120);
        $safeUa = substr(trim($uaFamily), 0, 64);

        $stmt = $pdo->prepare('SELECT id FROM device_sessions WHERE id = :id AND user_id = :uid LIMIT 1');
        $stmt->execute([':id' => $safeId, ':uid' => $userId]);
        if ($stmt->fetch()) {
            $upd = $pdo->prepare(
                'UPDATE device_sessions SET last_active_at = NOW(), ua_family = :ua WHERE id = :id AND user_id = :uid AND revoked_at IS NULL'
            );
            $upd->execute([':ua' => $safeUa, ':id' => $safeId, ':uid' => $userId]);
            return;
        }

        $ins = $pdo->prepare(
            'INSERT INTO device_sessions (id, user_id, device_name, ua_family, last_active_at, created_at)
             VALUES (:id, :uid, :name, :ua, NOW(), NOW())'
        );
        $ins->execute([':id' => $safeId, ':uid' => $userId, ':name' => $safeName, ':ua' => $safeUa]);
    }

    public static function renameDevice(PDO $pdo, string $userId, string $deviceId, string $name): bool
    {
        $clean = trim($name);
        if ($clean === '' || strlen($clean) > 120) {
            return false;
        }
        $stmt = $pdo->prepare(
            'UPDATE device_sessions SET device_name = :name WHERE id = :id AND user_id = :uid AND revoked_at IS NULL'
        );
        $stmt->execute([':name' => $clean, ':id' => $deviceId, ':uid' => $userId]);
        return $stmt->rowCount() > 0;
    }

    public static function revokeDevice(PDO $pdo, string $userId, string $deviceId): bool
    {
        $stmt = $pdo->prepare(
            'UPDATE device_sessions SET revoked_at = NOW() WHERE id = :id AND user_id = :uid AND revoked_at IS NULL'
        );
        $stmt->execute([':id' => $deviceId, ':uid' => $userId]);
        return $stmt->rowCount() > 0;
    }

    public static function revokeOtherDevices(PDO $pdo, string $userId, string $currentDeviceId): int
    {
        $stmt = $pdo->prepare(
            'UPDATE device_sessions SET revoked_at = NOW() WHERE user_id = :uid AND id <> :cur AND revoked_at IS NULL'
        );
        $stmt->execute([':uid' => $userId, ':cur' => $currentDeviceId]);
        return $stmt->rowCount();
    }

    private static function uuidV4(): string
    {
        $data = random_bytes(16);
        $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
        $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
    }
}
