<?php
declare(strict_types=1);

require_once __DIR__ . '/../Services/GoogleAuthService.php';
require_once __DIR__ . '/../Middleware/RateLimitMiddleware.php';

final class GoogleAuthController
{
    public static function providers(): void
    {
        jsonResponse([
            'ok' => true,
            'google_enabled' => GoogleAuthService::isEnabled(),
        ]);
    }

    public static function start(PDO $pdo): void
    {
        if (!GoogleAuthService::isEnabled()) {
            jsonError('FEATURE_DISABLED', 'Google sign-in is currently disabled.', 403);
        }
        $mode = (string) ($_GET['mode'] ?? 'login');
        $userId = null;
        if ($mode === 'link') {
            if (empty($_SESSION['user_id'])) {
                jsonError('UNAUTHORIZED', 'Sign in first to link Google.', 401);
            }
            $userId = (string) $_SESSION['user_id'];
        }
        $returnTo = (string) ($_GET['return_to'] ?? '/');
        $url = GoogleAuthService::createAuthRequest($pdo, $mode, $userId, $returnTo);
        header('Location: ' . $url, true, 302);
        exit;
    }

    public static function callback(PDO $pdo): void
    {
        if (!GoogleAuthService::isEnabled()) {
            header('Location: /?auth_error=disabled', true, 302);
            exit;
        }
        RateLimitMiddleware::check($pdo, 'google_callback', (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 20, 60);

        $code = (string) ($_GET['code'] ?? '');
        $state = (string) ($_GET['state'] ?? '');
        if ($code === '' || $state === '') {
            header('Location: /?auth_error=cancelled', true, 302);
            exit;
        }

        $st = GoogleAuthService::consumeState($pdo, $state);
        if (!$st) {
            header('Location: /?auth_error=invalid_state', true, 302);
            exit;
        }

        try {
            $tokens = GoogleAuthService::exchangeCodeForTokens($code, (string) $st['code_verifier']);
            $claims = GoogleAuthService::verifyIdToken((string) $tokens['id_token'], (string) $st['nonce']);
        } catch (Throwable) {
            header('Location: /?auth_error=verification_failed', true, 302);
            exit;
        }

        $sub = (string) $claims['sub'];
        $email = GoogleAuthService::normalizeEmail((string) $claims['email']);
        $returnTo = GoogleAuthService::sanitizeReturnTo((string) ($st['return_to'] ?? '/'));

        // 1. Existing link by immutable Google sub
        $idStmt = $pdo->prepare("SELECT user_id FROM auth_identities WHERE provider = 'google' AND provider_user_id = :sub LIMIT 1");
        $idStmt->execute([':sub' => $sub]);
        $linked = $idStmt->fetch();

        if ($st['mode'] === 'link') {
            $targetUid = (string) $st['user_id'];
            if ($linked && $linked['user_id'] !== $targetUid) {
                header('Location: /?auth_error=google_already_linked_other', true, 302);
                exit;
            }
            if (!$linked) {
                self::insertIdentity($pdo, $targetUid, $sub, $email);
            }
            self::logLoginEvent($pdo, $targetUid, 'google_link');
            header('Location: ' . $returnTo, true, 302);
            exit;
        }

        if ($linked) {
            $uid = (string) $linked['user_id'];
            $pdo->prepare("UPDATE auth_identities SET last_login_at = UTC_TIMESTAMP() WHERE provider = 'google' AND provider_user_id = :sub")
                ->execute([':sub' => $sub]);
            self::establishSession($pdo, $uid, 'google');
            header('Location: ' . $returnTo, true, 302);
            exit;
        }

        // 2. Match existing Veilnote account by normalized email
        $uStmt = $pdo->prepare('SELECT id, password_hash FROM users WHERE LOWER(email) = :email LIMIT 1');
        $uStmt->execute([':email' => $email]);
        $existingUser = $uStmt->fetch();

        if ($existingUser) {
            $uid = (string) $existingUser['id'];
            $profStmt = $pdo->prepare('SELECT email_verified_at FROM user_profiles WHERE user_id = :uid LIMIT 1');
            $profStmt->execute([':uid' => $uid]);
            $prof = $profStmt->fetch();
            $isVerified = !empty($prof['email_verified_at']);

            if (!$isVerified && !empty($existingUser['password_hash'])) {
                // Prevent pre-registration takeover: require one-time email confirmation
                header('Location: /?auth_error=verify_email_to_link', true, 302);
                exit;
            }

            self::insertIdentity($pdo, $uid, $sub, $email);
            self::establishSession($pdo, $uid, 'google_linked_login');
            header('Location: ' . $returnTo, true, 302);
            exit;
        }

        // 3. New Google-only account (password_hash = NULL)
        $newUid = generateUuidV4();
        $pdo->beginTransaction();
        try {
            $pdo->prepare('INSERT INTO users (id, email, password_hash, created_at, last_login_at) VALUES (:id, :email, NULL, UTC_TIMESTAMP(), UTC_TIMESTAMP())')
                ->execute([':id' => $newUid, ':email' => $email]);
            self::insertIdentity($pdo, $newUid, $sub, $email);
            $pdo->commit();
        } catch (Throwable) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            header('Location: /?auth_error=account_create_failed', true, 302);
            exit;
        }

        self::establishSession($pdo, $newUid, 'google_register');
        header('Location: ' . $returnTo, true, 302);
        exit;
    }

    public static function methods(PDO $pdo, string $userId): void
    {
        $uStmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :uid LIMIT 1');
        $uStmt->execute([':uid' => $userId]);
        $user = $uStmt->fetch();

        $idStmt = $pdo->prepare('SELECT provider, email_at_link, linked_at FROM auth_identities WHERE user_id = :uid');
        $idStmt->execute([':uid' => $userId]);

        jsonResponse([
            'ok' => true,
            'google_enabled' => GoogleAuthService::isEnabled(),
            'has_password' => !empty($user['password_hash']),
            'providers' => $idStmt->fetchAll(),
        ]);
    }

    public static function unlinkGoogle(PDO $pdo, string $userId): void
    {
        $uStmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :uid LIMIT 1');
        $uStmt->execute([':uid' => $userId]);
        $user = $uStmt->fetch();
        if (empty($user['password_hash'])) {
            jsonError('LAST_METHOD', 'Add a password before unlinking Google so you do not lose access.', 422);
        }
        $pdo->prepare("DELETE FROM auth_identities WHERE user_id = :uid AND provider = 'google'")
            ->execute([':uid' => $userId]);
        jsonResponse(['ok' => true]);
    }

    public static function setPassword(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $pw = (string) ($body['password'] ?? '');
        if (strlen($pw) < 10) {
            jsonError('VALIDATION_ERROR', 'Password must be at least 10 characters.', 422);
        }
        $hash = password_hash($pw, PASSWORD_BCRYPT);
        $pdo->prepare('UPDATE users SET password_hash = :hash WHERE id = :uid')
            ->execute([':hash' => $hash, ':uid' => $userId]);
        jsonResponse(['ok' => true]);
    }

    private static function insertIdentity(PDO $pdo, string $userId, string $sub, string $email): void
    {
        $pdo->prepare(
            "INSERT INTO auth_identities (id, user_id, provider, provider_user_id, email_at_link, email_verified, linked_at, last_login_at)
             VALUES (:id, :uid, 'google', :sub, :email, 1, UTC_TIMESTAMP(), UTC_TIMESTAMP())"
        )->execute([
            ':id' => generateUuidV4(),
            ':uid' => $userId,
            ':sub' => $sub,
            ':email' => $email,
        ]);
    }

    private static function establishSession(PDO $pdo, string $userId, string $method): void
    {
        session_regenerate_id(true);
        $_SESSION['user_id'] = $userId;
        AuthController::issueRefreshToken($pdo, $userId, 'Google Sign-In');
        $pdo->prepare('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = :uid')->execute([':uid' => $userId]);
        self::logLoginEvent($pdo, $userId, $method);
    }

    private static function logLoginEvent(PDO $pdo, string $userId, string $method): void
    {
        $ipHash = hash('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? '') . envValue('APP_SECRET', 'veilnote'));
        $ua = substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 64);
        $pdo->prepare('INSERT INTO login_events (user_id, method, ip_hash, ua_family) VALUES (:uid, :m, :ip, :ua)')
            ->execute([':uid' => $userId, ':m' => $method, ':ip' => $ipHash, ':ua' => $ua]);
    }
}
