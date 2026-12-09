<?php
declare(strict_types=1);

/**
 * User model (PDO prepared statements only).
 */
final class User
{
    public static function findByEmail(PDO $pdo, string $email): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, email, password_hash, created_at, last_login_at
             FROM users
             WHERE email = :email
             LIMIT 1'
        );
        $stmt->execute([':email' => mb_strtolower(trim($email))]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public static function findById(PDO $pdo, string $id): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, email, created_at, last_login_at
             FROM users
             WHERE id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public static function findWithPasswordById(PDO $pdo, string $id): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, email, password_hash, created_at, last_login_at
             FROM users
             WHERE id = :id
             LIMIT 1'
        );
        $stmt->execute([':id' => $id]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public static function create(PDO $pdo, string $email, string $passwordHash): array
    {
        $id = generateUuidV4();
        $cleanEmail = mb_strtolower(trim($email));
        $stmt = $pdo->prepare(
            'INSERT INTO users (id, email, password_hash, created_at, last_login_at)
             VALUES (:id, :email, :hash, NOW(), NOW())'
        );
        $stmt->execute([
            ':id' => $id,
            ':email' => $cleanEmail,
            ':hash' => $passwordHash,
        ]);
        return self::findById($pdo, $id) ?? ['id' => $id, 'email' => $cleanEmail];
    }

    public static function updateLastLogin(PDO $pdo, string $id): void
    {
        $stmt = $pdo->prepare('UPDATE users SET last_login_at = NOW() WHERE id = :id');
        $stmt->execute([':id' => $id]);
    }

    public static function updatePassword(PDO $pdo, string $id, string $passwordHash): void
    {
        $stmt = $pdo->prepare('UPDATE users SET password_hash = :hash WHERE id = :id');
        $stmt->execute([':hash' => $passwordHash, ':id' => $id]);
    }

    public static function deleteById(PDO $pdo, string $id): void
    {
        $stmt = $pdo->prepare('DELETE FROM users WHERE id = :id');
        $stmt->execute([':id' => $id]);
    }
}
