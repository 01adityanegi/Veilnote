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
            // Try refresh token silently and rotate it on use
            $rawToken = $_COOKIE[AuthMiddleware::REFRESH_COOKIE] ?? '';
            if (is_string($rawToken) && strlen($rawToken) >= 32) {
                $tokenHash = hash('sha256', $rawToken);
                $stmt = $pdo->prepare(
                    'SELECT id, user_id, device_label FROM refresh_tokens WHERE token_hash = :hash AND expires_at > NOW() LIMIT 1'
                );
                $stmt->execute([':hash' => $tokenHash]);
                $row = $stmt->fetch();
                if ($row) {
                    $newRaw = bin2hex(random_bytes(32));
                    $newHash = hash('sha256', $newRaw);
                    $days = max(1, (int) envValue('REMEMBER_DAYS', '90'));
                    $newExpiry = date('Y-m-d H:i:s', time() + ($days * 86400));

                    $pdo->prepare('DELETE FROM refresh_tokens WHERE id = :id')->execute([':id' => $row['id']]);
                    $pdo->prepare(
                        'INSERT INTO refresh_tokens (id, user_id, token_hash, device_label, expires_at, created_at)
                         VALUES (:id, :user_id, :token_hash, :label, :expires_at, NOW())'
                    )->execute([
                        ':id' => generateUuidV4(),
                        ':user_id' => $row['user_id'],
                        ':token_hash' => $newHash,
                        ':label' => $row['device_label'],
                        ':expires_at' => $newExpiry,
                    ]);

                    AuthMiddleware::setRefreshCookie($newRaw, $days);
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
        $ageBand = (string) ($body['age_band'] ?? '18_plus');
        $username = trim((string) ($body['username'] ?? ''));
        $displayName = trim((string) ($body['display_name'] ?? ''));
        $consent = array_key_exists('consent', $body) ? !empty($body['consent']) : true;

        if ($ageBand === 'under_13') {
            jsonError('UNDER_AGE', 'Accounts are not available for users under 13.', 422);
        }
        if (!in_array($ageBand, ['13_17', '18_plus'], true)) {
            jsonError('INVALID_AGE_BAND', 'Please confirm your age group.', 422);
        }
        if (!$consent) {
            jsonError('CONSENT_REQUIRED', 'Please accept the Community Guidelines and Privacy Policy.', 422);
        }

        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 255) {
            jsonError('INVALID_EMAIL', 'Please enter a valid email address.', 422);
        }

        if (strlen($password) < 8 || strlen($password) > 128) {
            jsonError('WEAK_PASSWORD', 'Password must be between 8 and 128 characters.', 422);
        }

        if ($username !== '') {
            $uErr = UserProfile::validateUsername($username);
            if ($uErr !== null) {
                jsonError('INVALID_USERNAME', $uErr, 422);
            }
            if (!UserProfile::isUsernameAvailable($pdo, $username)) {
                jsonError('USERNAME_TAKEN', 'This username is already taken.', 409);
            }
        }

        if (User::findByEmail($pdo, $email) !== null) {
            jsonError('EMAIL_EXISTS', 'An account with this email already exists.', 409);
        }

        $hash = password_hash($password, self::passwordAlgo());
        $user = User::create($pdo, $email, $hash);
        $profile = UserProfile::ensureProfileExists($pdo, $user['id'], $email, [
            'username' => $username,
            'display_name' => $displayName,
            'age_band' => $ageBand,
        ]);

        self::sendVerificationEmail($pdo, $user['id'], $email);

        session_regenerate_id(true);
        $_SESSION['user_id'] = $user['id'];
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

        if ($remember) {
            self::issueRefreshToken($pdo, $user['id'], (string) ($body['device_label'] ?? 'Mobile Browser'));
        }

        jsonResponse([
            'ok' => true,
            'user' => $user,
            'profile' => ProfileController::formatProfile($profile, 0, true),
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

    public static function issueRefreshToken(PDO $pdo, string $userId, string $label): void
    {
        $raw = bin2hex(random_bytes(32));
        $hash = hash('sha256', $raw);
        $days = max(1, (int) envValue('REMEMBER_DAYS', '90'));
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

    public static function verifyEmail(PDO $pdo): void
    {
        $body = readJsonBody();
        $token = trim((string) ($body['token'] ?? $_GET['token'] ?? ''));
        if ($token === '') {
            jsonError('INVALID_TOKEN', 'Verification token is required.', 422);
        }

        $hash = hash('sha256', $token);
        $stmt = $pdo->prepare(
            "SELECT id, user_id FROM email_tokens
             WHERE token_hash = :hash AND type = 'verify_email' AND used_at IS NULL AND expires_at > NOW()
             LIMIT 1"
        );
        $stmt->execute([':hash' => $hash]);
        $row = $stmt->fetch();
        if (!$row) {
            jsonError('INVALID_OR_EXPIRED_TOKEN', 'Verification link is invalid or has expired.', 400);
        }

        $pdo->prepare('UPDATE email_tokens SET used_at = NOW() WHERE id = :id')->execute([':id' => $row['id']]);
        $pdo->prepare('UPDATE user_profiles SET email_verified_at = NOW() WHERE user_id = :uid')->execute([':uid' => $row['user_id']]);

        jsonResponse(['ok' => true, 'email_verified' => true]);
    }

    public static function resendVerification(PDO $pdo, string $userId): void
    {
        $user = User::findById($pdo, $userId);
        if (!$user) {
            jsonError('NOT_FOUND', 'User not found.', 404);
        }
        $profile = UserProfile::ensureProfileExists($pdo, $userId, $user['email']);
        if (!empty($profile['email_verified_at'])) {
            jsonResponse(['ok' => true, 'already_verified' => true]);
        }

        $sent = self::sendVerificationEmail($pdo, $userId, $user['email']);
        jsonResponse(['ok' => true, 'sent' => $sent]);
    }

    public static function forgotPassword(PDO $pdo): void
    {
        $body = readJsonBody();
        $email = mb_strtolower(trim((string) ($body['email'] ?? '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            jsonError('INVALID_EMAIL', 'Please enter a valid email address.', 422);
        }

        $user = User::findByEmail($pdo, $email);
        if ($user) {
            $raw = bin2hex(random_bytes(24));
            $hash = hash('sha256', $raw);
            $expiresAt = date('Y-m-d H:i:s', time() + 3600);
            $stmt = $pdo->prepare(
                "INSERT INTO email_tokens (id, user_id, type, token_hash, expires_at)
                 VALUES (:id, :uid, 'reset_password', :hash, :exp)"
            );
            $stmt->execute([
                ':id' => generateUuidV4(),
                ':uid' => $user['id'],
                ':hash' => $hash,
                ':exp' => $expiresAt,
            ]);
            $appUrl = rtrim(envValue('APP_URL', 'http://localhost:8000'), '/');
            $link = "{$appUrl}/?reset_token={$raw}";
            MailerService::send(
                $email,
                'Reset your Veilnote password',
                "Use this link to reset your Veilnote password (valid for 1 hour):\n{$link}"
            );
        }

        // Always return ok to avoid email enumeration
        jsonResponse(['ok' => true]);
    }

    public static function resetPassword(PDO $pdo): void
    {
        $body = readJsonBody();
        $token = trim((string) ($body['token'] ?? ''));
        $next = (string) ($body['new_password'] ?? '');
        if ($token === '') {
            jsonError('INVALID_TOKEN', 'Reset token is required.', 422);
        }
        if (strlen($next) < 8 || strlen($next) > 128) {
            jsonError('WEAK_PASSWORD', 'Password must be between 8 and 128 characters.', 422);
        }

        $hash = hash('sha256', $token);
        $stmt = $pdo->prepare(
            "SELECT id, user_id FROM email_tokens
             WHERE token_hash = :hash AND type = 'reset_password' AND used_at IS NULL AND expires_at > NOW()
             LIMIT 1"
        );
        $stmt->execute([':hash' => $hash]);
        $row = $stmt->fetch();
        if (!$row) {
            jsonError('INVALID_OR_EXPIRED_TOKEN', 'Reset link is invalid or has expired.', 400);
        }

        $pdo->prepare('UPDATE email_tokens SET used_at = NOW() WHERE id = :id')->execute([':id' => $row['id']]);
        User::updatePassword($pdo, $row['user_id'], password_hash($next, self::passwordAlgo()));
        $pdo->prepare('DELETE FROM refresh_tokens WHERE user_id = :uid')->execute([':uid' => $row['user_id']]);

        jsonResponse(['ok' => true]);
    }

    private static function sendVerificationEmail(PDO $pdo, string $userId, string $email): bool
    {
        $raw = bin2hex(random_bytes(24));
        $hash = hash('sha256', $raw);
        $expiresAt = date('Y-m-d H:i:s', time() + 86400);

        $stmt = $pdo->prepare(
            "INSERT INTO email_tokens (id, user_id, type, token_hash, expires_at)
             VALUES (:id, :uid, 'verify_email', :hash, :exp)"
        );
        $stmt->execute([
            ':id' => generateUuidV4(),
            ':uid' => $userId,
            ':hash' => $hash,
            ':exp' => $expiresAt,
        ]);

        $appUrl = rtrim(envValue('APP_URL', 'http://localhost:8000'), '/');
        $link = "{$appUrl}/?verify_token={$raw}";
        return MailerService::send(
            $email,
            'Verify your Veilnote email',
            "Welcome to Veilnote. Verify your email to enable friending and gallery publishing:\n{$link}"
        );
    }
}
