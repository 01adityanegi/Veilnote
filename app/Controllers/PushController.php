<?php
declare(strict_types=1);

require_once __DIR__ . '/../Services/PushService.php';
require_once __DIR__ . '/../Services/NotificationComposer.php';
require_once __DIR__ . '/../Middleware/RateLimitMiddleware.php';

final class PushController
{
    public static function vapidKey(): void
    {
        jsonResponse([
            'ok' => true,
            'public_key' => envValue('VAPID_PUBLIC_KEY', ''),
        ]);
    }

    public static function subscribe(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $deviceId = trim((string) ($body['device_id'] ?? ''));
        $endpoint = trim((string) ($body['endpoint'] ?? ''));
        $keys = $body['keys'] ?? [];
        $platform = (string) ($body['platform'] ?? 'unknown');
        if (!in_array($platform, ['ios', 'android', 'desktop', 'unknown'], true)) {
            $platform = 'unknown';
        }
        $uaFamily = substr(trim((string) ($body['ua_family'] ?? '')), 0, 64);
        $devicePrefs = isset($body['device_prefs']) && is_array($body['device_prefs'])
            ? json_encode($body['device_prefs'], JSON_UNESCAPED_UNICODE)
            : null;

        if ($deviceId === '' || $endpoint === '' || !is_array($keys)) {
            jsonError('VALIDATION_ERROR', 'device_id, endpoint, and keys are required.', 422);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO push_subscriptions (id, user_id, device_id, endpoint, keys_json, platform, ua_family, active, last_seen_at, device_prefs, created_at)
             VALUES (:id, :user_id, :device_id, :endpoint, :keys_json, :platform, :ua_family, 1, UTC_TIMESTAMP(), :device_prefs, UTC_TIMESTAMP())
             ON DUPLICATE KEY UPDATE
               endpoint = VALUES(endpoint),
               keys_json = VALUES(keys_json),
               platform = VALUES(platform),
               ua_family = VALUES(ua_family),
               active = 1,
               last_error = NULL,
               last_seen_at = UTC_TIMESTAMP(),
               device_prefs = COALESCE(VALUES(device_prefs), device_prefs)'
        );
        $stmt->execute([
            ':id' => generateUuidV4(),
            ':user_id' => $userId,
            ':device_id' => substr($deviceId, 0, 64),
            ':endpoint' => $endpoint,
            ':keys_json' => json_encode($keys),
            ':platform' => $platform,
            ':ua_family' => $uaFamily,
            ':device_prefs' => $devicePrefs,
        ]);

        jsonResponse(['ok' => true]);
    }

    public static function unsubscribe(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $deviceId = trim((string) ($body['device_id'] ?? ''));
        if ($deviceId === '') {
            jsonError('VALIDATION_ERROR', 'device_id is required.', 422);
        }
        $stmt = $pdo->prepare('UPDATE push_subscriptions SET active = 0 WHERE user_id = :user_id AND device_id = :device_id');
        $stmt->execute([':user_id' => $userId, ':device_id' => $deviceId]);
        jsonResponse(['ok' => true]);
    }

    public static function ack(PDO $pdo): void
    {
        $body = readJsonBody();
        $occId = trim((string) ($body['occurrence_id'] ?? ''));
        $eventType = (string) ($body['event'] ?? 'delivered'); // delivered | opened | dismissed
        if ($occId === '' || !in_array($eventType, ['delivered', 'opened', 'dismissed'], true)) {
            jsonError('VALIDATION_ERROR', 'occurrence_id and valid event are required.', 422);
        }

        $sel = $pdo->prepare('SELECT id, user_id, status FROM reminder_occurrences WHERE id = :id LIMIT 1');
        $sel->execute([':id' => $occId]);
        $occ = $sel->fetch();
        if (!$occ) {
            jsonResponse(['ok' => true]);
        }

        if ($eventType === 'delivered' && $occ['status'] === 'sent') {
            $pdo->prepare("UPDATE reminder_occurrences SET status = 'delivered', delivered_at = UTC_TIMESTAMP() WHERE id = :id")
                ->execute([':id' => $occId]);
        } elseif ($eventType === 'opened') {
            $pdo->prepare("UPDATE reminder_occurrences SET status = 'opened', opened_at = UTC_TIMESTAMP() WHERE id = :id")
                ->execute([':id' => $occId]);
        }

        PushService::logEvent($pdo, $occId, (string) $occ['user_id'], null, $eventType, 200, null, null);
        jsonResponse(['ok' => true]);
    }

    public static function action(PDO $pdo): void
    {
        $body = readJsonBody();
        $token = trim((string) ($body['action_token'] ?? ''));
        $action = (string) ($body['action'] ?? '');
        $snoozeMin = max(1, min(1440, (int) ($body['snooze_min'] ?? 10)));

        if ($token === '' || !in_array($action, ['done', 'snooze'], true)) {
            jsonError('VALIDATION_ERROR', 'Valid action_token and action (done|snooze) are required.', 422);
        }

        $verified = PushService::verifyAndConsumeActionToken($pdo, $token);
        if (!$verified) {
            jsonError('INVALID_TOKEN', 'Action token is invalid, expired, or already used.', 401);
        }

        $occId = (string) $verified['occurrence_id'];
        $userId = (string) $verified['user_id'];

        $sel = $pdo->prepare('SELECT reminder_id FROM reminder_occurrences WHERE id = :id AND user_id = :uid LIMIT 1');
        $sel->execute([':id' => $occId, ':uid' => $userId]);
        $occ = $sel->fetch();
        if (!$occ) {
            jsonError('NOT_FOUND', 'Occurrence not found.', 404);
        }

        if ($action === 'done') {
            $pdo->prepare("UPDATE reminder_occurrences SET status = 'done' WHERE id = :id")
                ->execute([':id' => $occId]);
            $pdo->prepare("UPDATE reminders SET status = 'done', version = version + 1 WHERE id = :rid AND user_id = :uid")
                ->execute([':rid' => $occ['reminder_id'], ':uid' => $userId]);
            PushService::logEvent($pdo, $occId, $userId, null, 'action_done', 200, null, null);
            jsonResponse(['ok' => true, 'status' => 'done']);
        }

        // Snooze: mark current occurrence snoozed and schedule a new one
        $pdo->prepare("UPDATE reminder_occurrences SET status = 'snoozed' WHERE id = :id")
            ->execute([':id' => $occId]);
        $nextFire = gmdate('Y-m-d H:i:s', time() + $snoozeMin * 60);
        $newOccId = generateUuidV4();
        $occKey = hash('sha256', $occ['reminder_id'] . '|snooze|' . $nextFire . '|' . $newOccId);
        $pdo->prepare(
            "INSERT INTO reminder_occurrences (id, reminder_id, user_id, fire_at_utc, status, occurrence_key)
             VALUES (:id, :rid, :uid, :fire, 'scheduled', :okey)"
        )->execute([
            ':id' => $newOccId,
            ':rid' => $occ['reminder_id'],
            ':uid' => $userId,
            ':fire' => $nextFire,
            ':okey' => $occKey,
        ]);

        PushService::logEvent($pdo, $occId, $userId, null, 'action_snooze', 200, null, null);
        jsonResponse(['ok' => true, 'status' => 'snoozed', 'next_fire_utc' => $nextFire]);
    }

    public static function sendTest(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $delaySec = max(0, min(15, (int) ($body['delay_sec'] ?? 0)));
        if ($delaySec > 0) {
            sleep($delaySec);
        }

        $subStmt = $pdo->prepare('SELECT * FROM push_subscriptions WHERE user_id = :uid AND active = 1');
        $subStmt->execute([':uid' => $userId]);
        $subs = $subStmt->fetchAll();
        if (!$subs) {
            jsonError('NO_SUBSCRIPTION', 'No active push subscription found for this device.', 404);
        }

        $payload = json_encode([
            'occurrence_id' => null,
            'title' => 'Veilnote test notification',
            'body' => 'Push delivery is active on this device.',
            'tag' => 'vn-test-' . time(),
            'url' => '/?tab=settings',
            'vibrate' => true,
            'timestamp' => time() * 1000,
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        $sent = 0;
        $lastStatus = 0;
        foreach ($subs as $sub) {
            $res = PushService::sendRawPush($sub, $payload, ['ttl' => 300, 'urgency' => 'high']);
            $lastStatus = $res['status'];
            if ($lastStatus >= 200 && $lastStatus < 300) {
                $sent++;
            }
        }

        jsonResponse(['ok' => $sent > 0, 'sent_count' => $sent, 'http_status' => $lastStatus]);
    }

    public static function health(PDO $pdo, string $userId): void
    {
        $vapidConfigured = envValue('VAPID_PUBLIC_KEY', '') !== '' && envValue('VAPID_PRIVATE_KEY', '') !== '';
        $subStmt = $pdo->prepare(
            'SELECT COUNT(*) AS active_count, MAX(last_success_at) AS last_success_at, MAX(last_error) AS last_error
             FROM push_subscriptions WHERE user_id = :uid AND active = 1'
        );
        $subStmt->execute([':uid' => $userId]);
        $subInfo = $subStmt->fetch() ?: [];

        $prefStmt = $pdo->prepare('SELECT * FROM notification_preferences WHERE user_id = :uid LIMIT 1');
        $prefStmt->execute([':uid' => $userId]);
        $prefs = $prefStmt->fetch() ?: [];

        $unconfStmt = $pdo->prepare(
            "SELECT COUNT(*) FROM reminder_occurrences
             WHERE user_id = :uid AND status = 'sent' AND sent_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 MINUTE)"
        );
        $unconfStmt->execute([':uid' => $userId]);
        $unconfirmedCount = (int) $unconfStmt->fetchColumn();

        jsonResponse([
            'ok' => true,
            'vapid_configured' => $vapidConfigured,
            'active_subscriptions' => (int) ($subInfo['active_count'] ?? 0),
            'last_success_at' => $subInfo['last_success_at'] ?? null,
            'last_error' => $subInfo['last_error'] ?? null,
            'quiet_hours_blocking' => PushService::isWithinQuietHours($prefs),
            'unconfirmed_count' => $unconfirmedCount,
        ]);
    }

    public static function missed(PDO $pdo, string $userId): void
    {
        $stmt = $pdo->prepare(
            "SELECT o.id AS occurrence_id, o.reminder_id, o.fire_at_utc, o.status,
                    r.target_type, r.target_id, r.vault_id, r.message
             FROM reminder_occurrences o
             JOIN reminders r ON r.id = o.reminder_id
             WHERE o.user_id = :uid
               AND o.status IN ('missed', 'sent', 'failed')
               AND o.fire_at_utc <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 MINUTE)
             ORDER BY o.fire_at_utc DESC
             LIMIT 25"
        );
        $stmt->execute([':uid' => $userId]);
        $rows = $stmt->fetchAll();

        $items = [];
        foreach ($rows as $row) {
            $isVault = !empty($row['vault_id']);
            $items[] = [
                'occurrence_id' => $row['occurrence_id'],
                'reminder_id' => $row['reminder_id'],
                'fire_at_utc' => $row['fire_at_utc'],
                'status' => $row['status'],
                'target_type' => $isVault ? 'vault' : $row['target_type'],
                'target_id' => $isVault ? null : $row['target_id'],
                'title' => $isVault ? 'Reminder' : (($row['message'] ?? '') !== '' ? $row['message'] : 'Scheduled reminder'),
                'is_vault' => $isVault,
            ];
        }

        jsonResponse(['ok' => true, 'items' => $items]);
    }

    public static function cronDispatch(PDO $pdo): void
    {
        $secret = envValue('CRON_SECRET', '');
        $provided = (string) ($_SERVER['HTTP_X_CRON_SECRET'] ?? '');
        if ($secret === '' || !hash_equals($secret, $provided)) {
            jsonError('UNAUTHORIZED', 'Invalid cron secret.', 401);
        }
        RateLimitMiddleware::check($pdo, 'cron_dispatch', (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'), 10, 60);
        $dispatched = PushService::dispatchDueReminders($pdo, 100);
        jsonResponse(['ok' => true, 'dispatched' => $dispatched]);
    }
}
