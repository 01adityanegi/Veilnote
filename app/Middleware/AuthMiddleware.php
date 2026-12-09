<?php
declare(strict_types=1);

/**
 * Authenticates requests via PHP session or rotating refresh token cookie.
 */
final class AuthMiddleware
{
    public const REFRESH_COOKIE = 'veilnote_rt';

    public static function requireUser(PDO $pdo): string
    {
        if (!empty($_SESSION['user_id']) && is_string($_SESSION['user_id'])) {
            return $_SESSION['user_id'];
        }

        // Attempt rotating refresh token auto-login
        $rawToken = $_COOKIE[self::REFRESH_COOKIE] ?? '';
        if (is_string($rawToken) && strlen($rawToken) >= 32) {
            $tokenHash = hash('sha256', $rawToken);
            $stmt = $pdo->prepare(
                'SELECT id, user_id, device_label, expires_at
                 FROM refresh_tokens
                 WHERE token_hash = :hash AND expires_at > NOW()
                 LIMIT 1'
            );
            $stmt->execute([':hash' => $tokenHash]);
            $row = $stmt->fetch();

            if ($row) {
                // Rotate token
                $newRaw = bin2hex(random_bytes(32));
                $newHash = hash('sha256', $newRaw);
                $days = max(1, (int) envValue('REMEMBER_DAYS', '30'));
                $newExpiry = date('Y-m-d H:i:s', time() + ($days * 86400));

                $del = $pdo->prepare('DELETE FROM refresh_tokens WHERE id = :id');
                $del->execute([':id' => $row['id']]);

                $ins = $pdo->prepare(
                    'INSERT INTO refresh_tokens (id, user_id, token_hash, device_label, expires_at, created_at)
                     VALUES (:id, :user_id, :token_hash, :label, :expires_at, NOW())'
                );
                $ins->execute([
                    ':id' => generateUuidV4(),
                    ':user_id' => $row['user_id'],
                    ':token_hash' => $newHash,
                    ':label' => $row['device_label'],
                    ':expires_at' => $newExpiry,
                ]);

                self::setRefreshCookie($newRaw, $days);
                session_regenerate_id(true);
                $_SESSION['user_id'] = $row['user_id'];
                return $row['user_id'];
            }
        }

        jsonError('UNAUTHORIZED', 'Authentication required.', 401);
    }

    public static function setRefreshCookie(string $rawToken, int $days): void
    {
        setcookie(self::REFRESH_COOKIE, $rawToken, [
            'expires' => time() + ($days * 86400),
            'path' => '/',
            'domain' => '',
            'secure' => isHttpsRequest(),
            'httponly' => true,
            'samesite' => 'Strict',
        ]);
    }

    public static function clearRefreshCookie(): void
    {
        setcookie(self::REFRESH_COOKIE, '', [
            'expires' => time() - 3600,
            'path' => '/',
            'domain' => '',
            'secure' => isHttpsRequest(),
            'httponly' => true,
            'samesite' => 'Strict',
        ]);
    }
}
