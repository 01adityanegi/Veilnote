<?php
declare(strict_types=1);

/**
 * Generate VAPID P-256 keys for Web Push (RFC 8292).
 * Usage: php scripts/generate_vapid.php
 */

if (php_sapi_name() !== 'cli') {
    fwrite(STDERR, "CLI only.\n");
    exit(1);
}

function base64UrlEncode(string $bin): string
{
    return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
}

$res = openssl_pkey_new([
    'curve_name' => 'prime256v1',
    'private_key_type' => OPENSSL_KEYTYPE_EC,
]);
if ($res === false) {
    fwrite(STDERR, "OpenSSL failed to generate prime256v1 keypair.\n");
    exit(1);
}

$details = openssl_pkey_get_details($res);
$ec = $details['ec'] ?? null;
if (!$ec || empty($ec['x']) || empty($ec['y']) || empty($ec['d'])) {
    fwrite(STDERR, "Failed to extract EC key coordinates.\n");
    exit(1);
}

$x = str_pad($ec['x'], 32, "\x00", STR_PAD_LEFT);
$y = str_pad($ec['y'], 32, "\x00", STR_PAD_LEFT);
$d = str_pad($ec['d'], 32, "\x00", STR_PAD_LEFT);

$publicKey = base64UrlEncode("\x04" . $x . $y);
$privateKey = base64UrlEncode($d);

echo "# Add these to your .env file:\n";
echo "VAPID_SUBJECT=mailto:notifications@veilnote.local\n";
echo "VAPID_PUBLIC_KEY={$publicKey}\n";
echo "VAPID_PRIVATE_KEY={$privateKey}\n";
