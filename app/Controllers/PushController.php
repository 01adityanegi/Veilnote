<?php
declare(strict_types=1);

final class PushController
{
    public static function vapidKey(): void
    {
        jsonResponse([
            'ok' => true,
            'public_key' => envValue('VAPID_PUBLIC_KEY', ''),
        ]);
    }

    public static function subscribe(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $deviceId = trim((string) ($body['device_id'] ?? ''));
        $endpoint = trim((string) ($body['endpoint'] ?? ''));
        $keys = $body['keys'] ?? [];

        if ($deviceId === '' || $endpoint === '' || !is_array($keys)) {
            jsonError('VALIDATION_ERROR', 'device_id, endpoint, and keys are required.', 422);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO push_subscriptions (id, user_id, device_id, endpoint, keys_json, created_at)
             VALUES (:id, :user_id, :device_id, :endpoint, :keys_json, NOW())
             ON DUPLICATE KEY UPDATE endpoint = VALUES(endpoint), keys_json = VALUES(keys_json)'
        );
        $stmt->execute([
            ':id' => generateUuidV4(),
            ':user_id' => $userId,
            ':device_id' => substr($deviceId, 0, 64),
            ':endpoint' => $endpoint,
            ':keys_json' => json_encode($keys),
        ]);

        jsonResponse(['ok' => true]);
    }

    public static function unsubscribe(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $deviceId = trim((string) ($body['device_id'] ?? ''));
        $stmt = $pdo->prepare('DELETE FROM push_subscriptions WHERE user_id = :user_id AND device_id = :device_id');
        $stmt->execute([':user_id' => $userId, ':device_id' => $deviceId]);
        jsonResponse(['ok' => true]);
    }
}
