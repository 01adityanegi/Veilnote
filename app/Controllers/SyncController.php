<?php
declare(strict_types=1);

final class SyncController
{
    public static function sync(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $changes = is_array($body['changes'] ?? null) ? $body['changes'] : [];
        $since = isset($body['since']) && is_string($body['since']) && $body['since'] !== ''
            ? $body['since']
            : null;

        $result = SyncService::processSync($pdo, $userId, $changes, $since);
        jsonResponse(['ok' => true] + $result);
    }
}
