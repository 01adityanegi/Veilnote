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
}
