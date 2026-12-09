<?php
declare(strict_types=1);

/**
 * Validates CSRF token on all state-changing requests.
 */
final class CsrfMiddleware
{
    public static function verify(): void
    {
        $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
            return;
        }

        $headerToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        $sessionToken = $_SESSION['csrf_token'] ?? '';

        if (
            !is_string($headerToken) ||
            !is_string($sessionToken) ||
            $sessionToken === '' ||
            !hash_equals($sessionToken, $headerToken)
        ) {
            jsonError('CSRF_INVALID', 'Invalid or missing CSRF token.', 403);
        }
    }
}
