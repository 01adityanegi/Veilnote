<?php
declare(strict_types=1);

final class AuthController
{
    private static function passwordAlgo(): string|int
    {
        return defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
    }

    public static function csrf(): void
    {
        jsonResponse([
            'ok' => true,
            'csrf_token' => $_SESSION['csrf_token'] ?? '',
        ]);
    }

    public static function me(PDO $pdo): void
    {
        if (empty($_SESSION['user_id'])) {
            // Try refresh token silently
            $rawToken = $_COOKIE[AuthMiddleware::REFRESH_COOKIE] ?? '';
            if (is_string($rawToken) && strlen($rawToken) >= 32) {
                $tokenHash = hash('sha256', $rawToken);
                $stmt = $pdo->prepare(
                    'SELECT user_id FROM refresh_tokens WHERE token_hash = :hash AND expires_at > NOW() LIMIT 1'
                );
                $stmt->execute([':hash' => $tokenHash]);
                $row = $stmt->fetch();
                if ($row) {
                    session_regenerate_id(true);
                    $_SESSION['user_id'] = $row['user_id'];
                }
            }
        }

        if (empty($_SESSION['user_id'])) {
            jsonResponse([
                'ok' => true,
                'authenticated' => false,
                'user' => null,
                'csrf_token' => $_SESSION['csrf_token'] ?? '',
            ]);
        }

        $user = User::findById($pdo, (string) $_SESSION['user_id']);
        if (!$user) {
            unset($_SESSION['user_id']);
            jsonResponse([
                'ok' => true,
                'authenticated' => false,
                'user' => null,
                'csrf_token' => $_SESSION['csrf_token'] ?? '',
            ]);
        }

        jsonResponse([
            'ok' => true,
            'authenticated' => true,
            'user' => $user,
            'csrf_token' => $_SESSION['csrf_token'] ?? '',
        ]);
    }

    public static function register(PDO $pdo): void
    {
        $body = readJsonBody();
        $email = trim((string) ($body['email'] ?? ''));
        $password = (string) ($body['password'] ?? '');
        $remember = !empty($body['remember']);

        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 255) {
            jsonError('INVALID_EMAIL', 'Please enter a valid email address.', 422);
        }

        if (strlen($password) < 8 || strlen($password) > 128) {
            jsonError('WEAK_PASSWORD', 'Password must be between 8 and 128 characters.', 422);
        }

        if (User::findByEmail($pdo, $email) !== null) {
            jsonError('EMAIL_EXISTS', 'An account with this email already exists.', 409);
        }

        $hash = password_hash($password, self::passwordAlgo());
        $user = User::create($pdo, $email, $hash);

        session_regenerate_id(true);
        $_SESSION['user_id'] = $user['id'];
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

        if ($remember) {
            self::issueRefreshToken($pdo, $user['id'], (string) ($body['device_label'] ?? 'Mobile Browser'));
        }

        jsonResponse([
            'ok' => true,
            'user' => $user,
            'csrf_token' => $_SESSION['csrf_token'],
        ], 201);
    }

    public static function login(PDO $pdo): void
    {
        $body = readJsonBody();
        $email = trim((string) ($body['email'] ?? ''));
        $password = (string) ($body['password'] ?? '');
        $remember = !empty($body['remember']);

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            jsonError('INVALID_EMAIL', 'Please enter a valid email address.', 422);
        }

        RateLimitMiddleware::checkLoginAllowed($pdo, $email);

        $user = User::findByEmail($pdo, $email);
        if (!$user || !password_verify($password, $user['password_hash'])) {
            RateLimitMiddleware::recordAttempt($pdo, $email, false);
            jsonError('INVALID_CREDENTIALS', 'Incorrect email or password.', 401);
        }

        RateLimitMiddleware::recordAttempt($pdo, $email, true);
        User::updateLastLogin($pdo, $user['id']);

        if (password_needs_rehash($user['password_hash'], self::passwordAlgo())) {
            User::updatePassword($pdo, $user['id'], password_hash($password, self::passwordAlgo()));
        }

        session_regenerate_id(true);
        $_SESSION['user_id'] = $user['id'];
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

        if ($remember) {
            self::issueRefreshToken($pdo, $user['id'], (string) ($body['device_label'] ?? 'Mobile Browser'));
        }

        unset($user['password_hash']);
        jsonResponse([
            'ok' => true,
            'user' => $user,
            'csrf_token' => $_SESSION['csrf_token'],
        ]);
    }

    public static function logout(PDO $pdo): void
    {
        $rawToken = $_COOKIE[AuthMiddleware::REFRESH_COOKIE] ?? '';
        if (is_string($rawToken) && $rawToken !== '') {
            $stmt = $pdo->prepare('DELETE FROM refresh_tokens WHERE token_hash = :hash');
            $stmt->execute([':hash' => hash('sha256', $rawToken)]);
        }
        AuthMiddleware::clearRefreshCookie();

        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', [
                'expires' => time() - 3600,
                'path' => $params['path'],
                'domain' => $params['domain'],
                'secure' => (bool) $params['secure'],
                'httponly' => (bool) $params['httponly'],
                'samesite' => $params['samesite'] ?? 'Strict',
            ]);
        }
        session_destroy();

        jsonResponse(['ok' => true]);
    }

    public static function changePassword(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $current = (string) ($body['current_password'] ?? '');
        $next = (string) ($body['new_password'] ?? '');

        if (strlen($next) < 8 || strlen($next) > 128) {
            jsonError('WEAK_PASSWORD', 'New password must be between 8 and 128 characters.', 422);
        }

        $user = User::findWithPasswordById($pdo, $userId);
        if (!$user || !password_verify($current, $user['password_hash'])) {
            jsonError('INVALID_CREDENTIALS', 'Current password is incorrect.', 401);
        }

        User::updatePassword($pdo, $userId, password_hash($next, self::passwordAlgo()));
        // Revoke existing refresh tokens
        $stmt = $pdo->prepare('DELETE FROM refresh_tokens WHERE user_id = :user_id');
        $stmt->execute([':user_id' => $userId]);

        jsonResponse(['ok' => true]);
    }

    public static function deleteAccount(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $password = (string) ($body['password'] ?? '');
        $confirm = (string) ($body['confirm'] ?? '');

        if ($confirm !== 'DELETE') {
            jsonError('CONFIRMATION_REQUIRED', 'Type DELETE to confirm account deletion.', 422);
        }

        $user = User::findWithPasswordById($pdo, $userId);
        if (!$user || !password_verify($password, $user['password_hash'])) {
            jsonError('INVALID_CREDENTIALS', 'Password is incorrect.', 401);
        }

        User::deleteById($pdo, $userId);
        AuthMiddleware::clearRefreshCookie();
        $_SESSION = [];
        session_destroy();

        jsonResponse(['ok' => true]);
    }

    private static function issueRefreshToken(PDO $pdo, string $userId, string $label): void
    {
        $raw = bin2hex(random_bytes(32));
        $hash = hash('sha256', $raw);
        $days = max(1, (int) envValue('REMEMBER_DAYS', '30'));
        $expiresAt = date('Y-m-d H:i:s', time() + ($days * 86400));

        $stmt = $pdo->prepare(
            'INSERT INTO refresh_tokens (id, user_id, token_hash, device_label, expires_at, created_at)
             VALUES (:id, :user_id, :hash, :label, :expires_at, NOW())'
        );
        $stmt->execute([
            ':id' => generateUuidV4(),
            ':user_id' => $userId,
            ':hash' => $hash,
            ':label' => substr($label, 0, 128),
            ':expires_at' => $expiresAt,
        ]);

        AuthMiddleware::setRefreshCookie($raw, $days);
    }
}
