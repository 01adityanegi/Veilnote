<?php
declare(strict_types=1);

/**
 * Veilnote Google OAuth 2.0 (PKCE + OpenID Connect) Service
 * - Pure PHP 8.2 OpenSSL RS256 JWKS verification (zero external dependencies)
 * - Strict iss, aud, exp, nonce, email_verified=true validation
 * - Single-use 10-minute state + PKCE verifier
 * - Feature-flagged via GOOGLE_AUTH_ENABLED
 */
final class GoogleAuthService
{
    public const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
    public const TOKEN_URL = 'https://oauth2.googleapis.com/token';
    public const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

    public static function isEnabled(): bool
    {
        return envValue('GOOGLE_AUTH_ENABLED', 'false') === 'true'
            && envValue('GOOGLE_CLIENT_ID', '') !== ''
            && envValue('GOOGLE_CLIENT_SECRET', '') !== '';
    }

    public static function base64UrlEncode(string $bin): string
    {
        return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
    }

    public static function base64UrlDecode(string $str): string
    {
        $pad = strlen($str) % 4;
        if ($pad > 0) $str .= str_repeat('=', 4 - $pad);
        $out = base64_decode(strtr($str, '-_', '+/'), true);
        return $out === false ? '' : $out;
    }

    public static function normalizeEmail(string $email): string
    {
        return strtolower(trim($email));
    }

    public static function sanitizeReturnTo(string $raw): string
    {
        if (preg_match('#^/(\?[a-zA-Z0-9_=&-]+)?$#', $raw)) {
            return $raw;
        }
        return '/';
    }

    public static function createAuthRequest(PDO $pdo, string $mode = 'login', ?string $userId = null, string $returnTo = '/'): string
    {
        $state = self::base64UrlEncode(random_bytes(24));
        $nonce = self::base64UrlEncode(random_bytes(24));
        $verifier = self::base64UrlEncode(random_bytes(32));
        $challenge = self::base64UrlEncode(hash('sha256', $verifier, true));

        $stmt = $pdo->prepare(
            "INSERT INTO oauth_states (state_hash, nonce, code_verifier, mode, user_id, return_to, expires_at)
             VALUES (:sh, :nonce, :ver, :mode, :uid, :ret, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))"
        );
        $stmt->execute([
            ':sh' => hash('sha256', $state),
            ':nonce' => $nonce,
            ':ver' => $verifier,
            ':mode' => $mode === 'link' ? 'link' : 'login',
            ':uid' => $userId,
            ':ret' => self::sanitizeReturnTo($returnTo),
        ]);

        $params = http_build_query([
            'client_id' => envValue('GOOGLE_CLIENT_ID', ''),
            'redirect_uri' => envValue('GOOGLE_REDIRECT_URI', ''),
            'response_type' => 'code',
            'scope' => 'openid email profile',
            'state' => $state,
            'nonce' => $nonce,
            'code_challenge' => $challenge,
            'code_challenge_method' => 'S256',
            'prompt' => 'select_account',
        ]);

        return self::AUTH_URL . '?' . $params;
    }

    public static function consumeState(PDO $pdo, string $state): ?array
    {
        $hash = hash('sha256', $state);
        $pdo->beginTransaction();
        try {
            $sel = $pdo->prepare(
                'SELECT state_hash, nonce, code_verifier, mode, user_id, return_to, expires_at, used_at
                 FROM oauth_states WHERE state_hash = :sh FOR UPDATE'
            );
            $sel->execute([':sh' => $hash]);
            $row = $sel->fetch();
            if (!$row || $row['used_at'] !== null || strtotime($row['expires_at'] . ' UTC') <= time()) {
                $pdo->rollBack();
                return null;
            }
            $pdo->prepare('UPDATE oauth_states SET used_at = UTC_TIMESTAMP() WHERE state_hash = :sh')
                ->execute([':sh' => $hash]);
            $pdo->commit();
            return $row;
        } catch (Throwable) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            return null;
        }
    }

    public static function exchangeCodeForTokens(string $code, string $codeVerifier): array
    {
        $ch = curl_init(self::TOKEN_URL);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => http_build_query([
                'code' => $code,
                'client_id' => envValue('GOOGLE_CLIENT_ID', ''),
                'client_secret' => envValue('GOOGLE_CLIENT_SECRET', ''),
                'redirect_uri' => envValue('GOOGLE_REDIRECT_URI', ''),
                'grant_type' => 'authorization_code',
                'code_verifier' => $codeVerifier,
            ]),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 8,
        ]);
        $raw = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($status !== 200 || !is_string($raw)) {
            throw new RuntimeException('Token exchange failed');
        }
        $data = json_decode($raw, true);
        if (!is_array($data) || empty($data['id_token'])) {
            throw new RuntimeException('Missing id_token in response');
        }
        return $data;
    }

    /**
     * Verify OIDC ID token claims & RS256 signature against Google's cached JWKS.
     */
    public static function verifyIdToken(string $idToken, string $expectedNonce, ?array $jwksOverride = null): array
    {
        $parts = explode('.', $idToken);
        if (count($parts) !== 3) {
            throw new RuntimeException('Malformed ID token');
        }
        [$hdrB64, $payB64, $sigB64] = $parts;
        $header = json_decode(self::base64UrlDecode($hdrB64), true);
        $claims = json_decode(self::base64UrlDecode($payB64), true);
        $sig = self::base64UrlDecode($sigB64);

        if (!is_array($header) || !is_array($claims) || ($header['alg'] ?? '') !== 'RS256') {
            throw new RuntimeException('Unsupported ID token algorithm');
        }

        $jwks = $jwksOverride ?? self::fetchCachedJwks();
        $jwk = null;
        foreach (($jwks['keys'] ?? []) as $k) {
            if (($k['kid'] ?? '') === ($header['kid'] ?? '')) {
                $jwk = $k;
                break;
            }
        }
        if (!$jwk) {
            throw new RuntimeException('Signing key not found');
        }

        $pem = self::jwkToPem($jwk);
        $ok = openssl_verify("{$hdrB64}.{$payB64}", $sig, $pem, OPENSSL_ALGO_SHA256);
        if ($ok !== 1) {
            throw new RuntimeException('Invalid ID token signature');
        }

        $iss = (string) ($claims['iss'] ?? '');
        if (!in_array($iss, ['https://accounts.google.com', 'accounts.google.com'], true)) {
            throw new RuntimeException('Invalid issuer');
        }
        if (($claims['aud'] ?? '') !== envValue('GOOGLE_CLIENT_ID', '')) {
            throw new RuntimeException('Invalid audience');
        }
        if ((int) ($claims['exp'] ?? 0) <= time()) {
            throw new RuntimeException('Expired ID token');
        }
        if (!hash_equals($expectedNonce, (string) ($claims['nonce'] ?? ''))) {
            throw new RuntimeException('Invalid nonce');
        }
        if (empty($claims['email_verified']) || $claims['email_verified'] !== true) {
            throw new RuntimeException('Google email is not verified');
        }
        if (empty($claims['sub']) || empty($claims['email'])) {
            throw new RuntimeException('Missing sub or email claim');
        }

        return $claims;
    }

    public static function fetchCachedJwks(): array
    {
        $cachePath = sys_get_temp_dir() . '/veilnote_google_jwks.json';
        if (is_file($cachePath) && (time() - filemtime($cachePath)) < 3600) {
            $cached = json_decode((string) file_get_contents($cachePath), true);
            if (is_array($cached) && !empty($cached['keys'])) {
                return $cached;
            }
        }
        $ch = curl_init(self::JWKS_URL);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 6]);
        $raw = curl_exec($ch);
        curl_close($ch);
        $data = json_decode((string) $raw, true);
        if (!is_array($data) || empty($data['keys'])) {
            throw new RuntimeException('Failed to fetch Google JWKS');
        }
        file_put_contents($cachePath, (string) $raw);
        return $data;
    }

    public static function jwkToPem(array $jwk): string
    {
        $n = self::base64UrlDecode((string) ($jwk['n'] ?? ''));
        $e = self::base64UrlDecode((string) ($jwk['e'] ?? ''));
        if ($n === '' || $e === '') {
            throw new RuntimeException('Invalid RSA JWK');
        }
        $modulus = self::asn1Integer($n);
        $exponent = self::asn1Integer($e);
        $rsaPubKey = self::asn1Sequence($modulus . $exponent);
        $bitString = "\x03" . self::asn1Length(strlen($rsaPubKey) + 1) . "\x00" . $rsaPubKey;
        $algId = "\x30\x0d\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00";
        $spki = self::asn1Sequence($algId . $bitString);
        return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($spki), 64, "\n") . "-----END PUBLIC KEY-----\n";
    }

    private static function asn1Length(int $len): string
    {
        if ($len < 128) return chr($len);
        $out = '';
        while ($len > 0) {
            $out = chr($len & 0xff) . $out;
            $len >>= 8;
        }
        return chr(0x80 | strlen($out)) . $out;
    }

    private static function asn1Integer(string $bin): string
    {
        if (ord($bin[0]) > 0x7f) $bin = "\x00" . $bin;
        return "\x02" . self::asn1Length(strlen($bin)) . $bin;
    }

    private static function asn1Sequence(string $inner): string
    {
        return "\x30" . self::asn1Length(strlen($inner)) . $inner;
    }
}
