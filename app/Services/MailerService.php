<?php
declare(strict_types=1);

/**
 * Pure-PHP SMTP Mailer Service using .env configuration.
 */
final class MailerService
{
    public static function send(string $toEmail, string $subject, string $textBody): bool
    {
        $host = envValue('SMTP_HOST', '');
        $port = (int) envValue('SMTP_PORT', '587');
        $user = envValue('SMTP_USER', '');
        $pass = envValue('SMTP_PASS', '');
        $enc = strtolower(envValue('SMTP_ENCRYPTION', 'tls'));
        $fromEmail = envValue('SMTP_FROM_EMAIL', 'noreply@veilnote.local');
        $fromName = envValue('SMTP_FROM_NAME', 'Veilnote');

        // In local development without SMTP configured, log to temp/dev mail log and return true
        if ($host === '') {
            if (envValue('APP_ENV', 'development') === 'development') {
                $logDir = dirname(__DIR__, 2) . '/storage';
                if (!is_dir($logDir)) {
                    @mkdir($logDir, 0750, true);
                }
                $entry = sprintf("[%s] TO: %s | SUBJECT: %s\n%s\n---\n", date('c'), $toEmail, $subject, $textBody);
                @file_put_contents($logDir . '/dev_mail.log', $entry, FILE_APPEND);
                return true;
            }
            return false;
        }

        $remote = ($enc === 'ssl' ? 'ssl://' : 'tcp://') . $host . ':' . $port;
        $sock = @stream_socket_client($remote, $errno, $errstr, 10);
        if (!$sock) {
            return false;
        }

        try {
            stream_set_timeout($sock, 10);
            if (!self::expectCode($sock, 220)) return false;

            $ehloHost = parse_url(envValue('APP_URL', 'http://localhost'), PHP_URL_HOST) ?: 'localhost';
            self::writeLine($sock, "EHLO {$ehloHost}");
            if (!self::expectCode($sock, 250)) return false;

            if ($enc === 'tls') {
                self::writeLine($sock, 'STARTTLS');
                if (!self::expectCode($sock, 220)) return false;
                if (!stream_socket_enable_crypto($sock, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                    return false;
                }
                self::writeLine($sock, "EHLO {$ehloHost}");
                if (!self::expectCode($sock, 250)) return false;
            }

            if ($user !== '' && $pass !== '') {
                self::writeLine($sock, 'AUTH LOGIN');
                if (!self::expectCode($sock, 334)) return false;
                self::writeLine($sock, base64_encode($user));
                if (!self::expectCode($sock, 334)) return false;
                self::writeLine($sock, base64_encode($pass));
                if (!self::expectCode($sock, 235)) return false;
            }

            self::writeLine($sock, "MAIL FROM:<{$fromEmail}>");
            if (!self::expectCode($sock, 250)) return false;
            self::writeLine($sock, "RCPT TO:<{$toEmail}>");
            if (!self::expectCode($sock, 250)) return false;
            self::writeLine($sock, 'DATA');
            if (!self::expectCode($sock, 354)) return false;

            $safeFromName = str_replace(["\r", "\n"], '', $fromName);
            $safeSubject = str_replace(["\r", "\n"], '', $subject);
            $headers = [
                "From: {$safeFromName} <{$fromEmail}>",
                "To: <{$toEmail}>",
                "Subject: {$safeSubject}",
                'MIME-Version: 1.0',
                'Content-Type: text/plain; charset=UTF-8',
                'Content-Transfer-Encoding: 8bit',
            ];
            $normalizedBody = str_replace(["\r\n", "\r"], "\n", $textBody);
            $normalizedBody = preg_replace('/^\./m', '..', $normalizedBody) ?? $normalizedBody;
            $message = implode("\r\n", $headers) . "\r\n\r\n" . str_replace("\n", "\r\n", $normalizedBody) . "\r\n.";

            fwrite($sock, $message . "\r\n");
            if (!self::expectCode($sock, 250)) return false;

            self::writeLine($sock, 'QUIT');
            return true;
        } finally {
            fclose($sock);
        }
    }

    private static function writeLine($sock, string $line): void
    {
        fwrite($sock, $line . "\r\n");
    }

    private static function expectCode($sock, int $expected): bool
    {
        $last = '';
        while (($line = fgets($sock, 512)) !== false) {
            $last = $line;
            if (strlen($line) >= 4 && $line[3] === ' ') {
                break;
            }
        }
        return (int) substr($last, 0, 3) === $expected;
    }
}
