<?php
declare(strict_types=1);

/**
 * UserProfile & PrivacySettings Model
 */
final class UserProfile
{
    public static function validateUsername(string $username): ?string
    {
        $clean = trim($username);
        if (!preg_match('/^[a-zA-Z0-9_]{3,20}$/', $clean)) {
            return 'Username must be 3-20 characters using letters, numbers, or underscores.';
        }

        $lower = strtolower($clean);
        $cfg = require dirname(__DIR__) . '/Config/moderation.php';
        if (in_array($lower, $cfg['reserved_usernames'], true)) {
            return 'This username is reserved.';
        }
        foreach ($cfg['blocked_words'] as $word) {
            if (str_contains($lower, $word)) {
                return 'Username contains disallowed language.';
            }
        }
        return null;
    }

    public static function containsDisallowedText(string $text): bool
    {
        $lower = mb_strtolower($text);
        $cfg = require dirname(__DIR__) . '/Config/moderation.php';
        foreach ($cfg['blocked_words'] as $word) {
            if (str_contains($lower, $word)) {
                return true;
            }
        }
        return false;
    }

    public static function isUsernameAvailable(PDO $pdo, string $username, ?string $excludeUserId = null): bool
    {
        $lower = strtolower(trim($username));
        if ($excludeUserId !== null) {
            $stmt = $pdo->prepare('SELECT 1 FROM user_profiles WHERE username_lower = :u AND user_id != :uid LIMIT 1');
            $stmt->execute([':u' => $lower, ':uid' => $excludeUserId]);
        } else {
            $stmt = $pdo->prepare('SELECT 1 FROM user_profiles WHERE username_lower = :u LIMIT 1');
            $stmt->execute([':u' => $lower]);
        }
        return !(bool) $stmt->fetchColumn();
    }

    public static function findByUserId(PDO $pdo, string $userId): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT up.*, u.email, u.created_at AS joined_at
             FROM user_profiles up
             JOIN users u ON u.id = up.user_id
             WHERE up.user_id = :uid
             LIMIT 1'
        );
        $stmt->execute([':uid' => $userId]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public static function findByUsername(PDO $pdo, string $username): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT up.*, u.created_at AS joined_at
             FROM user_profiles up
             JOIN users u ON u.id = up.user_id
             WHERE up.username_lower = :u
             LIMIT 1'
        );
        $stmt->execute([':u' => strtolower(trim($username))]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public static function ensureProfileExists(PDO $pdo, string $userId, string $email, array $opts = []): array
    {
        $existing = self::findByUserId($pdo, $userId);
        if ($existing) {
            return $existing;
        }

        $ageBand = ($opts['age_band'] ?? '18_plus') === '13_17' ? '13_17' : '18_plus';
        $isMinor = $ageBand === '13_17' ? 1 : 0;
        $privacyMode = $isMinor ? 'private' : 'friends';

        $username = trim((string) ($opts['username'] ?? ''));
        if ($username === '' || self::validateUsername($username) !== null || !self::isUsernameAvailable($pdo, $username)) {
            $base = preg_replace('/[^a-zA-Z0-9_]/', '', explode('@', $email)[0]) ?: 'user';
            $base = substr($base, 0, 14);
            if (strlen($base) < 3) {
                $base = str_pad($base, 3, '0');
            }
            $username = $base . '_' . substr(bin2hex(random_bytes(3)), 0, 5);
        }

        $displayName = trim((string) ($opts['display_name'] ?? ''));
        if ($displayName === '') {
            $displayName = $username;
        }
        $displayName = mb_substr($displayName, 0, 60);

        $stmt = $pdo->prepare(
            'INSERT INTO user_profiles
             (user_id, username, username_lower, display_name, privacy_mode, age_band, is_minor_restricted)
             VALUES (:uid, :uname, :ulower, :dname, :pmode, :aband, :minor)'
        );
        $stmt->execute([
            ':uid' => $userId,
            ':uname' => $username,
            ':ulower' => strtolower($username),
            ':dname' => $displayName,
            ':pmode' => $privacyMode,
            ':aband' => $ageBand,
            ':minor' => $isMinor,
        ]);

        $privStmt = $pdo->prepare('INSERT IGNORE INTO privacy_settings (user_id) VALUES (:uid)');
        $privStmt->execute([':uid' => $userId]);

        return self::findByUserId($pdo, $userId) ?? [];
    }

    public static function getPrivacySettings(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare('SELECT * FROM privacy_settings WHERE user_id = :uid LIMIT 1');
        $stmt->execute([':uid' => $userId]);
        $row = $stmt->fetch();
        if ($row) {
            return $row;
        }
        $pdo->prepare('INSERT IGNORE INTO privacy_settings (user_id) VALUES (:uid)')->execute([':uid' => $userId]);
        $stmt->execute([':uid' => $userId]);
        return $stmt->fetch() ?: [
            'user_id' => $userId,
            'streak_visibility' => 'nobody',
            'habit_visibility' => 'nobody',
            'ring_visibility' => 'nobody',
            'task_count_visibility' => 'nobody',
            'activity_visibility' => 'nobody',
            'show_online_status' => 0,
            'hide_from_leaderboards' => 0,
            'disable_gamification' => 0,
            'allow_nudges' => 1,
            'accountability_partner_id' => null,
        ];
    }
}
