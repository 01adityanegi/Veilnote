<?php
declare(strict_types=1);

/**
 * Veilnote Core Configuration & Helpers
 */

(static function (): void {
    $envPath = dirname(__DIR__, 2) . '/.env';
    if (!is_file($envPath)) {
        $envPath = dirname(__DIR__, 2) . '/.env.example';
    }
    if (is_file($envPath)) {
        $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if ($lines !== false) {
            foreach ($lines as $line) {
                $trimmed = trim($line);
                if ($trimmed === '' || str_starts_with($trimmed, '#')) {
                    continue;
                }
                $parts = explode('=', $trimmed, 2);
                if (count($parts) === 2) {
                    $key = trim($parts[0]);
                    $val = trim($parts[1], " \t\n\r\0\x0B\"'");
                    if (!array_key_exists($key, $_ENV)) {
                        $_ENV[$key] = $val;
                    }
                }
            }
        }
    }
})();

function envValue(string $key, string $default = ''): string
{
    $val = $_ENV[$key] ?? getenv($key);
    if ($val === false || $val === null || $val === '') {
        return $default;
    }
    return (string) $val;
}

function generateUuidV4(): string
{
    $data = random_bytes(16);
    $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
    $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
}

function isHttpsRequest(): bool
{
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }
    if (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https') {
        return true;
    }
    return envValue('COOKIE_SECURE', 'false') === 'true';
}

function startSecureSession(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $secure = isHttpsRequest();
    session_name(envValue('SESSION_NAME', 'veilnote_sid'));
    session_set_cookie_params([
        'lifetime' => (int) envValue('SESSION_LIFETIME', '86400'),
        'path' => '/',
        'domain' => '',
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
}

function setSecurityHeaders(bool $isApi = false): void
{
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(self), microphone=(self), geolocation=(), payment=()');
    if (isHttpsRequest()) {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }
    header(
        "Content-Security-Policy: default-src 'self'; " .
        "script-src 'self' 'wasm-unsafe-eval'; " .
        "style-src 'self' 'unsafe-inline'; " .
        "img-src 'self' blob: data:; " .
        "font-src 'self'; " .
        "media-src 'self'; " .
        "connect-src 'self'; " .
        "worker-src 'self'; " .
        "manifest-src 'self'; " .
        "object-src 'none'; " .
        "base-uri 'self'; " .
        "frame-ancestors 'none'"
    );
    if ($isApi) {
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store, no-cache, must-revalidate');
    }
}

function jsonResponse(array $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function jsonError(string $code, string $message, int $status = 400, array $details = []): never
{
    $payload = [
        'ok' => false,
        'error' => [
            'code' => $code,
            'message' => $message,
        ],
    ];
    if ($details !== []) {
        $payload['error']['details'] = $details;
    }
    jsonResponse($payload, $status);
}

function readJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        jsonError('INVALID_JSON', 'Request body must be valid JSON.', 400);
    }
    return $decoded;
}
