<?php
declare(strict_types=1);

/**
 * Note model (normal & vault-encrypted notes, attachments, soft delete).
 */
final class Note
{
    public static function listByUser(PDO $pdo, string $userId, bool $includeArchived = false, bool $includeDeleted = false): array
    {
        $sql = 'SELECT id, user_id, vault_id, title, body, title_enc, body_enc, tags, pinned, color, archived,
                       created_at, updated_at, deleted_at, version
                FROM notes
                WHERE user_id = :user_id';
        if (!$includeDeleted) {
            $sql .= ' AND deleted_at IS NULL';
        }
        if (!$includeArchived && !$includeDeleted) {
            $sql .= ' AND archived = 0';
        }
        $sql .= ' ORDER BY pinned DESC, updated_at DESC';

        $stmt = $pdo->prepare($sql);
        $stmt->execute([':user_id' => $userId]);
        $rows = $stmt->fetchAll();

        foreach ($rows as &$row) {
            $row['tags'] = $row['tags'] ? json_decode((string) $row['tags'], true) : [];
            $row['pinned'] = (int) $row['pinned'];
            $row['archived'] = (int) $row['archived'];
            $row['version'] = (int) $row['version'];
        }
        return $rows;
    }

    public static function findForUser(PDO $pdo, string $userId, string $noteId): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, user_id, vault_id, title, body, title_enc, body_enc, tags, pinned, color, archived,
                    created_at, updated_at, deleted_at, version
             FROM notes
             WHERE id = :id AND user_id = :user_id
             LIMIT 1'
        );
        $stmt->execute([':id' => $noteId, ':user_id' => $userId]);
        $row = $stmt->fetch();
        if (!$row) {
            return null;
        }
        $row['tags'] = $row['tags'] ? json_decode((string) $row['tags'], true) : [];
        $row['pinned'] = (int) $row['pinned'];
        $row['archived'] = (int) $row['archived'];
        $row['version'] = (int) $row['version'];
        return $row;
    }

    public static function create(PDO $pdo, string $userId, array $data): array
    {
        $id = !empty($data['id']) && is_string($data['id']) ? $data['id'] : generateUuidV4();
        $vaultId = !empty($data['vault_id']) ? (string) $data['vault_id'] : null;
        $tags = isset($data['tags']) && is_array($data['tags']) ? json_encode(array_values($data['tags'])) : json_encode([]);

        $stmt = $pdo->prepare(
            'INSERT INTO notes
                (id, user_id, vault_id, title, body, title_enc, body_enc, tags, pinned, color, archived, created_at, updated_at, version)
             VALUES
                (:id, :user_id, :vault_id, :title, :body, :title_enc, :body_enc, :tags, :pinned, :color, :archived, NOW(), NOW(), 1)'
        );
        $stmt->execute([
            ':id' => $id,
            ':user_id' => $userId,
            ':vault_id' => $vaultId,
            ':title' => $vaultId ? null : ($data['title'] ?? ''),
            ':body' => $vaultId ? null : ($data['body'] ?? ''),
            ':title_enc' => $vaultId ? ($data['title_enc'] ?? null) : null,
            ':body_enc' => $vaultId ? ($data['body_enc'] ?? null) : null,
            ':tags' => $tags,
            ':pinned' => !empty($data['pinned']) ? 1 : 0,
            ':color' => $data['color'] ?? null,
            ':archived' => !empty($data['archived']) ? 1 : 0,
        ]);

        return self::findForUser($pdo, $userId, $id) ?? [];
    }

    public static function update(PDO $pdo, string $userId, string $noteId, array $data): ?array
    {
        $existing = self::findForUser($pdo, $userId, $noteId);
        if (!$existing) {
            return null;
        }

        $vaultId = array_key_exists('vault_id', $data) ? ($data['vault_id'] ?: null) : $existing['vault_id'];
        $tags = array_key_exists('tags', $data) && is_array($data['tags'])
            ? json_encode(array_values($data['tags']))
            : json_encode($existing['tags']);

        $stmt = $pdo->prepare(
            'UPDATE notes
             SET vault_id = :vault_id,
                 title = :title,
                 body = :body,
                 title_enc = :title_enc,
                 body_enc = :body_enc,
                 tags = :tags,
                 pinned = :pinned,
                 color = :color,
                 archived = :archived,
                 deleted_at = :deleted_at,
                 version = version + 1,
                 updated_at = NOW()
             WHERE id = :id AND user_id = :user_id'
        );

        $stmt->execute([
            ':id' => $noteId,
            ':user_id' => $userId,
            ':vault_id' => $vaultId,
            ':title' => $vaultId ? null : ($data['title'] ?? $existing['title']),
            ':body' => $vaultId ? null : ($data['body'] ?? $existing['body']),
            ':title_enc' => $vaultId ? ($data['title_enc'] ?? $existing['title_enc']) : null,
            ':body_enc' => $vaultId ? ($data['body_enc'] ?? $existing['body_enc']) : null,
            ':tags' => $tags,
            ':pinned' => array_key_exists('pinned', $data) ? (!empty($data['pinned']) ? 1 : 0) : $existing['pinned'],
            ':color' => array_key_exists('color', $data) ? $data['color'] : $existing['color'],
            ':archived' => array_key_exists('archived', $data) ? (!empty($data['archived']) ? 1 : 0) : $existing['archived'],
            ':deleted_at' => array_key_exists('deleted_at', $data) ? $data['deleted_at'] : $existing['deleted_at'],
        ]);

        return self::findForUser($pdo, $userId, $noteId);
    }

    public static function softDelete(PDO $pdo, string $userId, string $noteId): bool
    {
        $stmt = $pdo->prepare(
            'UPDATE notes SET deleted_at = NOW(), pinned = 0, version = version + 1, updated_at = NOW()
             WHERE id = :id AND user_id = :user_id AND deleted_at IS NULL'
        );
        $stmt->execute([':id' => $noteId, ':user_id' => $userId]);
        return $stmt->rowCount() > 0;
    }

    public static function restore(PDO $pdo, string $userId, string $noteId): bool
    {
        $stmt = $pdo->prepare(
            'UPDATE notes SET deleted_at = NULL, version = version + 1, updated_at = NOW()
             WHERE id = :id AND user_id = :user_id AND deleted_at IS NOT NULL'
        );
        $stmt->execute([':id' => $noteId, ':user_id' => $userId]);
        return $stmt->rowCount() > 0;
    }

    public static function purge(PDO $pdo, string $userId, string $noteId): bool
    {
        $stmt = $pdo->prepare('DELETE FROM notes WHERE id = :id AND user_id = :user_id');
        $stmt->execute([':id' => $noteId, ':user_id' => $userId]);
        return $stmt->rowCount() > 0;
    }
}
