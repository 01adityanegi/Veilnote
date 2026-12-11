<?php
declare(strict_types=1);

/**
 * Login rate limiting and temporary lockout backed by login_attempts table.
 */
final class RateLimitMiddleware
{
    public static function checkLoginAllowed(PDO $pdo, string $email): void
    {
        $maxAttempts = max(3, (int) envValue('LOGIN_MAX_ATTEMPTS', '5'));
        $lockSeconds = max(60, (int) envValue('LOGIN_LOCKOUT_SECONDS', '900'));
        $ip = self::clientIp();

        $stmt = $pdo->prepare(
            'SELECT COUNT(*) AS fail_count
             FROM login_attempts
             WHERE success = 0
               AND attempted_at >= DATE_SUB(NOW(), INTERVAL :window SECOND)
               AND (ip_address = :ip OR email = :email)'
        );
        $stmt->bindValue(':window', $lockSeconds, PDO::PARAM_INT);
        $stmt->bindValue(':ip', $ip, PDO::PARAM_STR);
        $stmt->bindValue(':email', mb_strtolower($email), PDO::PARAM_STR);
        $stmt->execute();

        $row = $stmt->fetch();
        if ((int) ($row['fail_count'] ?? 0) >= $maxAttempts) {
            jsonError(
                'RATE_LIMITED',
                'Too many failed login attempts. Please wait before trying again.',
                429,
                ['retry_after_seconds' => $lockSeconds]
            );
        }
    }

    public static function recordAttempt(PDO $pdo, string $email, bool $success): void
    {
        $stmt = $pdo->prepare(
            'INSERT INTO login_attempts (ip_address, email, attempted_at, success)
             VALUES (:ip, :email, NOW(), :success)'
        );
        $stmt->execute([
            ':ip' => self::clientIp(),
            ':email' => mb_strtolower($email),
            ':success' => $success ? 1 : 0,
        ]);

        if ($success) {
            $clear = $pdo->prepare(
                'DELETE FROM login_attempts WHERE success = 0 AND email = :email'
            );
            $clear->execute([':email' => mb_strtolower($email)]);
        }
    }

    private static function clientIp(): string
    {
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        return substr((string) $ip, 0, 45);
    }

    public static function checkSocialLimit(PDO $pdo, string $userId, string $action, int $maxPerMinute = 20): void
    {
        $windowStart = date('Y-m-d H:i:00');
        try {
            $stmt = $pdo->prepare(
                'INSERT INTO social_rate_limits (user_id, action, window_start, hit_count)
                 VALUES (:uid, :act, :ws, 1)
                 ON DUPLICATE KEY UPDATE hit_count = hit_count + 1'
            );
            $stmt->execute([':uid' => $userId, ':act' => $action, ':ws' => $windowStart]);

            $chk = $pdo->prepare(
                'SELECT hit_count FROM social_rate_limits WHERE user_id = :uid AND action = :act AND window_start = :ws LIMIT 1'
            );
            $chk->execute([':uid' => $userId, ':act' => $action, ':ws' => $windowStart]);
            if ((int) $chk->fetchColumn() > $maxPerMinute) {
                jsonError('RATE_LIMITED', 'Too many requests. Please slow down and try again shortly.', 429, ['retry_after_seconds' => 60]);
            }
        } catch (PDOException) {
            // Allow if migration 010 not yet applied
        }
    }
}
