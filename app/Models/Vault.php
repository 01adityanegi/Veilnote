<?php
declare(strict_types=1);

final class Vault
{
    public static function listByUser(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare(
            'SELECT id, user_id, name_enc, keyword_salt, keyword_verifier, kdf_params, is_decoy, created_at, updated_at
             FROM vaults
             WHERE user_id = :user_id
             ORDER BY created_at ASC'
        );
        $stmt->execute([':user_id' => $userId]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['kdf_params'] = $r['kdf_params'] ? json_decode((string) $r['kdf_params'], true) : [];
            $r['is_decoy'] = (int) $r['is_decoy'];
        }
        return $rows;
    }

    public static function upsert(PDO $pdo, string $userId, array $data): array
    {
        $id = !empty($data['id']) ? (string) $data['id'] : generateUuidV4();
        $kdf = json_encode($data['kdf_params'] ?? ['algo' => 'PBKDF2', 'hash' => 'SHA-256', 'iterations' => 600000]);

        $check = $pdo->prepare('SELECT id FROM vaults WHERE id = :id AND user_id = :user_id LIMIT 1');
        $check->execute([':id' => $id, ':user_id' => $userId]);
        $exists = (bool) $check->fetch();

        if (!$exists) {
            $stmt = $pdo->prepare(
                'INSERT INTO vaults (id, user_id, name_enc, keyword_salt, keyword_verifier, kdf_params, is_decoy, created_at, updated_at)
                 VALUES (:id, :user_id, :name_enc, :salt, :verifier, :kdf, :decoy, NOW(), NOW())'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $userId,
                ':name_enc' => $data['name_enc'],
                ':salt' => $data['keyword_salt'],
                ':verifier' => $data['keyword_verifier'],
                ':kdf' => $kdf,
                ':decoy' => !empty($data['is_decoy']) ? 1 : 0,
            ]);
        } else {
            $stmt = $pdo->prepare(
                'UPDATE vaults
                 SET name_enc = :name_enc, keyword_salt = :salt, keyword_verifier = :verifier,
                     kdf_params = :kdf, is_decoy = :decoy, updated_at = NOW()
                 WHERE id = :id AND user_id = :user_id'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $userId,
                ':name_enc' => $data['name_enc'],
                ':salt' => $data['keyword_salt'],
                ':verifier' => $data['keyword_verifier'],
                ':kdf' => $kdf,
                ':decoy' => !empty($data['is_decoy']) ? 1 : 0,
            ]);
        }

        $sel = $pdo->prepare('SELECT * FROM vaults WHERE id = :id AND user_id = :user_id LIMIT 1');
        $sel->execute([':id' => $id, ':user_id' => $userId]);
        return $sel->fetch() ?: [];
    }

    public static function deleteForUser(PDO $pdo, string $userId, string $id): bool
    {
        // Guard against cascade-deleting active vault notes: refuse if any notes still reference this vault
        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM notes WHERE vault_id = :id AND user_id = :user_id');
        $cntStmt->execute([':id' => $id, ':user_id' => $userId]);
        if ((int) $cntStmt->fetchColumn() > 0) {
            return false;
        }
        $stmt = $pdo->prepare('DELETE FROM vaults WHERE id = :id AND user_id = :user_id');
        $stmt->execute([':id' => $id, ':user_id' => $userId]);
        return $stmt->rowCount() > 0;
    }
}
