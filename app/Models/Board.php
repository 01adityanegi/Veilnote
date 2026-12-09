<?php
declare(strict_types=1);

final class Board
{
    public static function listByUser(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare(
            'SELECT id, user_id, vault_id, title, title_enc, paper_style, layers_json, layers_enc,
                    thumbnail_blob, created_at, updated_at, deleted_at, version
             FROM boards
             WHERE user_id = :user_id AND deleted_at IS NULL
             ORDER BY updated_at DESC'
        );
        $stmt->execute([':user_id' => $userId]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['layers'] = $r['layers_json'] ? json_decode((string) $r['layers_json'], true) : [];
            $r['version'] = (int) $r['version'];
        }
        return $rows;
    }

    public static function findForUser(PDO $pdo, string $userId, string $id): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, user_id, vault_id, title, title_enc, paper_style, layers_json, layers_enc,
                    thumbnail_blob, created_at, updated_at, deleted_at, version
             FROM boards
             WHERE id = :id AND user_id = :user_id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id, ':user_id' => $userId]);
        $row = $stmt->fetch();
        if (!$row) return null;
        $row['layers'] = $row['layers_json'] ? json_decode((string) $row['layers_json'], true) : [];
        $row['version'] = (int) $row['version'];
        return $row;
    }

    public static function upsert(PDO $pdo, string $userId, array $data): array
    {
        $id = !empty($data['id']) ? (string) $data['id'] : generateUuidV4();
        $vaultId = !empty($data['vault_id']) ? (string) $data['vault_id'] : null;
        $paper = in_array($data['paper_style'] ?? 'white', ['white', 'cream', 'chalkboard', 'transparent'], true)
            ? $data['paper_style']
            : 'white';
        $layersJson = isset($data['layers']) ? json_encode($data['layers']) : ($data['layers_json'] ?? json_encode([]));

        $existing = self::findForUser($pdo, $userId, $id);
        if (!$existing) {
            $stmt = $pdo->prepare(
                'INSERT INTO boards
                    (id, user_id, vault_id, title, title_enc, paper_style, layers_json, layers_enc, thumbnail_blob, created_at, updated_at, version)
                 VALUES
                    (:id, :user_id, :vault_id, :title, :title_enc, :paper, :layers_json, :layers_enc, :thumb, NOW(), NOW(), 1)'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $userId,
                ':vault_id' => $vaultId,
                ':title' => $vaultId ? null : ($data['title'] ?? 'Untitled Board'),
                ':title_enc' => $vaultId ? ($data['title_enc'] ?? null) : null,
                ':paper' => $paper,
                ':layers_json' => $vaultId ? null : $layersJson,
                ':layers_enc' => $vaultId ? ($data['layers_enc'] ?? null) : null,
                ':thumb' => $data['thumbnail_blob'] ?? null,
            ]);
        } else {
            $stmt = $pdo->prepare(
                'UPDATE boards
                 SET title = :title, title_enc = :title_enc, paper_style = :paper,
                     layers_json = :layers_json, layers_enc = :layers_enc,
                     thumbnail_blob = :thumb, deleted_at = :deleted_at,
                     version = version + 1, updated_at = NOW()
                 WHERE id = :id AND user_id = :user_id'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $userId,
                ':title' => $vaultId ? null : ($data['title'] ?? $existing['title']),
                ':title_enc' => $vaultId ? ($data['title_enc'] ?? $existing['title_enc']) : null,
                ':paper' => $paper,
                ':layers_json' => $vaultId ? null : $layersJson,
                ':layers_enc' => $vaultId ? ($data['layers_enc'] ?? $existing['layers_enc']) : null,
                ':thumb' => $data['thumbnail_blob'] ?? $existing['thumbnail_blob'],
                ':deleted_at' => $data['deleted_at'] ?? $existing['deleted_at'],
            ]);
        }

        return self::findForUser($pdo, $userId, $id) ?? [];
    }

    public static function softDelete(PDO $pdo, string $userId, string $id): bool
    {
        $stmt = $pdo->prepare(
            'UPDATE boards SET deleted_at = NOW(), version = version + 1, updated_at = NOW()
             WHERE id = :id AND user_id = :user_id AND deleted_at IS NULL'
        );
        $stmt->execute([':id' => $id, ':user_id' => $userId]);
        return $stmt->rowCount() > 0;
    }
}
