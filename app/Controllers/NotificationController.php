<?php
declare(strict_types=1);

/**
 * In-App Notification Center & SSE Stream Controller
 */
final class NotificationController
{
    public static function index(PDO $pdo, string $userId): void
    {
        $since = isset($_GET['since']) ? trim((string) $_GET['since']) : null;
        $items = Notification::listForUser($pdo, $userId, $since, 40);
        $unread = 0;
        foreach ($items as $item) {
            if (empty($item['read_at'])) {
                $unread++;
            }
        }
        $prefs = Notification::getPreferences($pdo, $userId);
        $etag = '"' . sha1(json_encode([$items, $unread])) . '"';
        if (($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) {
            http_response_code(304);
            exit;
        }
        header('ETag: ' . $etag);
        jsonResponse([
            'ok' => true,
            'unread_count' => $unread,
            'notifications' => $items,
            'preferences' => $prefs,
        ]);
    }

    public static function markRead(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $ids = is_array($body['ids'] ?? null) ? array_values(array_filter($body['ids'], 'is_string')) : [];
        Notification::markRead($pdo, $userId, $ids);
        jsonResponse(['ok' => true]);
    }

    public static function updatePreferences(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $prefs = Notification::updatePreferences($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'preferences' => $prefs]);
    }

    public static function stream(PDO $pdo, string $userId): void
    {
        if (envValue('REALTIME_MODE', 'sse') === 'poll') {
            jsonError('SSE_DISABLED', 'Use polling fallback.', 503);
        }

        // Release PHP session lock immediately so concurrent requests do not block
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
        }

        header('Content-Type: text/event-stream; charset=utf-8');
        header('Cache-Control: no-cache');
        header('X-Accel-Buffering: no');

        $lastCheck = $_SERVER['HTTP_LAST_EVENT_ID'] ?? date('Y-m-d H:i:s');
        $started = time();
        while (time() - $started < 25) {
            if (connection_aborted()) {
                break;
            }
            $items = Notification::listForUser($pdo, $userId, $lastCheck, 10);
            if ($items !== []) {
                $lastCheck = (string) $items[0]['created_at'];
                echo "id: {$lastCheck}\n";
                echo "event: notifications\n";
                echo 'data: ' . json_encode(['notifications' => $items], JSON_UNESCAPED_UNICODE) . "\n\n";
                @ob_flush();
                @flush();
            } else {
                echo ": keepalive\n\n";
                @ob_flush();
                @flush();
            }
            sleep(3);
        }
        exit;
    }
}
