<?php
declare(strict_types=1);

final class RecoveryController
{
    public static function summary(PDO $pdo, string $userId): void
    {
        $summary = RecoveryService::getSummary($pdo, $userId);
        jsonResponse(['ok' => true] + $summary);
    }

    public static function listVaultCodes(PDO $pdo, string $userId): void
    {
        $codes = RecoveryService::listVaultRecoveryMeta($pdo, $userId);
        jsonResponse(['ok' => true, 'vault_codes' => $codes]);
    }

    public static function storeVaultCode(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $vaultId = trim((string) ($body['vault_id'] ?? ''));
        $wrappedKeyEnc = trim((string) ($body['wrapped_key_enc'] ?? ''));
        $keyVersion = max(1, (int) ($body['key_version'] ?? 1));

        if ($vaultId === '' || $wrappedKeyEnc === '' || strlen($wrappedKeyEnc) > 4096) {
            jsonError('VALIDATION_ERROR', 'Valid vault_id and wrapped_key_enc are required.', 422);
        }

        try {
            $res = RecoveryService::upsertVaultRecoveryKey($pdo, $userId, $vaultId, $wrappedKeyEnc, $keyVersion);
            jsonResponse(['ok' => true] + $res, $res['rotated'] ? 200 : 201);
        } catch (RuntimeException $e) {
            if ($e->getMessage() === 'VAULT_NOT_FOUND') {
                jsonError('NOT_FOUND', 'Vault not found.', 404);
            }
            jsonError('RECOVERY_ERROR', 'Unable to save recovery key.', 400);
        }
    }

    public static function listDevices(PDO $pdo, string $userId): void
    {
        $currentId = isset($_SESSION['device_session_id']) ? (string) $_SESSION['device_session_id'] : null;
        $devices = RecoveryService::listDevices($pdo, $userId, $currentId);
        jsonResponse(['ok' => true, 'devices' => $devices]);
    }

    public static function renameDevice(PDO $pdo, string $userId, string $id): void
    {
        $body = readJsonBody();
        $name = trim((string) ($body['device_name'] ?? ''));
        if (!RecoveryService::renameDevice($pdo, $userId, $id, $name)) {
            jsonError('VALIDATION_ERROR', 'Device not found or invalid name.', 422);
        }
        jsonResponse(['ok' => true]);
    }

    public static function revokeDevice(PDO $pdo, string $userId, string $id): void
    {
        if (!RecoveryService::revokeDevice($pdo, $userId, $id)) {
            jsonError('NOT_FOUND', 'Device session not found.', 404);
        }
        $currentId = isset($_SESSION['device_session_id']) ? (string) $_SESSION['device_session_id'] : '';
        if ($currentId !== '' && $currentId === $id) {
            unset($_SESSION['user_id'], $_SESSION['device_session_id']);
        }
        jsonResponse(['ok' => true]);
    }

    public static function revokeOtherDevices(PDO $pdo, string $userId): void
    {
        $currentId = isset($_SESSION['device_session_id']) ? (string) $_SESSION['device_session_id'] : '';
        $count = RecoveryService::revokeOtherDevices($pdo, $userId, $currentId);
        jsonResponse(['ok' => true, 'revoked_count' => $count]);
    }

    public static function getUiState(PDO $pdo, string $userId): void
    {
        try {
            $stmt = $pdo->prepare(
                'SELECT onboarding_completed, intro_seen, last_tab, last_note_id, last_scroll_y, updated_at
                 FROM user_settings_sync WHERE user_id = :uid LIMIT 1'
            );
            $stmt->execute([':uid' => $userId]);
            $row = $stmt->fetch();
            jsonResponse([
                'ok' => true,
                'ui_state' => $row ? [
                    'onboarding_completed' => (bool) $row['onboarding_completed'],
                    'intro_seen' => (bool) $row['intro_seen'],
                    'last_tab' => (string) $row['last_tab'],
                    'last_note_id' => $row['last_note_id'] ?: null,
                    'last_scroll_y' => (int) $row['last_scroll_y'],
                ] : null,
            ]);
        } catch (Throwable) {
            jsonResponse(['ok' => true, 'ui_state' => null]);
        }
    }

    public static function saveUiState(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $allowedTabs = ['notes', 'tasks', 'habits', 'board', 'social', 'profile', 'settings'];
        $lastTab = in_array($body['last_tab'] ?? '', $allowedTabs, true) ? (string) $body['last_tab'] : 'notes';
        $lastNoteId = isset($body['last_note_id']) && is_string($body['last_note_id']) && $body['last_note_id'] !== ''
            ? substr($body['last_note_id'], 0, 36)
            : null;
        $scrollY = max(0, (int) ($body['last_scroll_y'] ?? 0));
        $onb = !empty($body['onboarding_completed']) ? 1 : 0;
        $intro = !empty($body['intro_seen']) ? 1 : 0;

        try {
            $stmt = $pdo->prepare(
                'INSERT INTO user_settings_sync (user_id, onboarding_completed, intro_seen, last_tab, last_note_id, last_scroll_y, updated_at)
                 VALUES (:uid, :onb, :intro, :tab, :nid, :sy, UTC_TIMESTAMP())
                 ON DUPLICATE KEY UPDATE
                   onboarding_completed = GREATEST(onboarding_completed, VALUES(onboarding_completed)),
                   intro_seen = GREATEST(intro_seen, VALUES(intro_seen)),
                   last_tab = VALUES(last_tab),
                   last_note_id = VALUES(last_note_id),
                   last_scroll_y = VALUES(last_scroll_y),
                   updated_at = UTC_TIMESTAMP()'
            );
            $stmt->execute([
                ':uid' => $userId,
                ':onb' => $onb,
                ':intro' => $intro,
                ':tab' => $lastTab,
                ':nid' => $lastNoteId,
                ':sy' => $scrollY,
            ]);
        } catch (Throwable) {
            // Non-fatal if migration 013 not yet applied
        }
        jsonResponse(['ok' => true]);
    }
}
