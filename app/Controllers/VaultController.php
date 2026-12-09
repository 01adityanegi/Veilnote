<?php
declare(strict_types=1);

final class VaultController
{
    public static function index(PDO $pdo, string $userId): void
    {
        jsonResponse(['ok' => true, 'vaults' => Vault::listByUser($pdo, $userId)]);
    }

    public static function store(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        if (empty($body['name_enc']) || empty($body['keyword_salt']) || empty($body['keyword_verifier'])) {
            jsonError('VALIDATION_ERROR', 'Encrypted vault metadata is required.', 422);
        }
        $vault = Vault::upsert($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'vault' => $vault], 201);
    }

    public static function update(PDO $pdo, string $userId, string $id): void
    {
        $body = readJsonBody();
        $body['id'] = $id;
        $vault = Vault::upsert($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'vault' => $vault]);
    }

    public static function destroy(PDO $pdo, string $userId, string $id): void
    {
        if (!Vault::deleteForUser($pdo, $userId, $id)) {
            jsonError('NOT_FOUND', 'Vault not found.', 404);
        }
        jsonResponse(['ok' => true]);
    }
}
