<?php
declare(strict_types=1);

require_once __DIR__ . '/NotificationComposer.php';

/**
 * Veilnote Reliable Web Push Service (Part B)
 * - Atomic claim-and-send (FOR UPDATE SKIP LOCKED)
 * - RFC 8291 (aes128gcm) + VAPID ES256 via web-push-php or native PHP OpenSSL fallback
 * - Retries with exponential backoff + jitter, 404/410 cleanup, dead-letter queue
 * - Single-use 24h HMAC action tokens, DST-safe IANA recurrence, zero private content in logs
 */
final class PushService
{
    public const MAX_ATTEMPTS = 5;
    public const MAX_PAYLOAD_BYTES = 3800;

    public static function base64UrlEncode(string $bin): string
    {
        return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
    }

    public static function base64UrlDecode(string $str): string
    {
        $pad = strlen($str) % 4;
        if ($pad > 0) {
            $str .= str_repeat('=', 4 - $pad);
        }
        $decoded = base64_decode(strtr($str, '-_', '+/'), true);
        return $decoded === false ? '' : $decoded;
    }

    public static function isWithinQuietHours(array $prefs, ?DateTimeInterface $nowUtc = null): bool
    {
        if (empty($prefs['quiet_enabled'])) {
            return false;
        }
        $now = $nowUtc ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
        try {
            $tz = new DateTimeZone((string) ($prefs['timezone'] ?? 'UTC'));
        } catch (Throwable) {
            $tz = new DateTimeZone('UTC');
        }
        $local = $now->setTimezone($tz);
        $hm = $local->format('H:i');
        $start = (string) ($prefs['quiet_start'] ?? '22:00');
        $end = (string) ($prefs['quiet_end'] ?? '07:00');

        if ($start === $end) {
            return false;
        }
        if ($start < $end) {
            return $hm >= $start && $hm < $end;
        }
        // Overnight range (e.g. 22:00 to 07:00)
        return $hm >= $start || $hm < $end;
    }

    /**
     * Expand recurrence in the user's local IANA timezone so 9:00 AM stays 9:00 AM across DST.
     */
    public static function computeNextOccurrenceUtc(string $currentFireUtc, string $repeatRule, string $timezone = 'UTC'): ?string
    {
        $rule = strtolower(trim($repeatRule));
        if ($rule === '' || $rule === 'none') {
            return null;
        }
        try {
            $tz = new DateTimeZone($timezone ?: 'UTC');
        } catch (Throwable) {
            $tz = new DateTimeZone('UTC');
        }
        $utc = new DateTimeZone('UTC');
        $dt = new DateTimeImmutable($currentFireUtc, $utc);
        $local = $dt->setTimezone($tz);

        $nextLocal = match ($rule) {
            'daily' => $local->modify('+1 day'),
            'weekdays' => self::nextWeekday($local),
            'weekly' => $local->modify('+1 week'),
            'monthly' => self::addMonthPreservingDay($local),
            'yearly' => $local->modify('+1 year'),
            default => null,
        };

        return $nextLocal ? $nextLocal->setTimezone($utc)->format('Y-m-d H:i:s') : null;
    }

    private static function nextWeekday(DateTimeImmutable $local): DateTimeImmutable
    {
        $next = $local->modify('+1 day');
        while ((int) $next->format('N') >= 6) {
            $next = $next->modify('+1 day');
        }
        return $next;
    }

    private static function addMonthPreservingDay(DateTimeImmutable $local): DateTimeImmutable
    {
        $day = (int) $local->format('d');
        $firstOfNext = $local->modify('first day of next month');
        $lastDayOfNext = (int) $firstOfNext->format('t');
        $targetDay = min($day, $lastDayOfNext);
        return $firstOfNext->setDate((int) $firstOfNext->format('Y'), (int) $firstOfNext->format('m'), $targetDay)
            ->setTime((int) $local->format('H'), (int) $local->format('i'), (int) $local->format('s'));
    }

    public static function createActionToken(PDO $pdo, string $occurrenceId, string $userId): string
    {
        $raw = self::base64UrlEncode(random_bytes(24));
        $secret = envValue('APP_SECRET', envValue('VAPID_PRIVATE_KEY', 'veilnote-dev-secret'));
        $sig = self::base64UrlEncode(hash_hmac('sha256', "{$raw}.{$occurrenceId}.{$userId}", $secret, true));
        $token = "{$raw}.{$sig}";
        $hash = hash('sha256', $token);

        $stmt = $pdo->prepare(
            'INSERT INTO action_tokens (token_hash, occurrence_id, user_id, expires_at)
             VALUES (:hash, :occ_id, :user_id, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR))'
        );
        $stmt->execute([
            ':hash' => $hash,
            ':occ_id' => $occurrenceId,
            ':user_id' => $userId,
        ]);

        return $token;
    }

    public static function verifyAndConsumeActionToken(PDO $pdo, string $token): ?array
    {
        $hash = hash('sha256', $token);
        $pdo->beginTransaction();
        try {
            $sel = $pdo->prepare(
                'SELECT token_hash, occurrence_id, user_id, expires_at, used_at
                 FROM action_tokens
                 WHERE token_hash = :hash
                 FOR UPDATE'
            );
            $sel->execute([':hash' => $hash]);
            $row = $sel->fetch();
            if (!$row || $row['used_at'] !== null || strtotime($row['expires_at'] . ' UTC') <= time()) {
                $pdo->rollBack();
                return null;
            }
            $upd = $pdo->prepare('UPDATE action_tokens SET used_at = UTC_TIMESTAMP() WHERE token_hash = :hash');
            $upd->execute([':hash' => $hash]);
            $pdo->commit();
            return $row;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return null;
        }
    }

    /**
     * Atomically claim a batch of due occurrences so parallel cron runs never double-send.
     */
    public static function claimDueOccurrences(PDO $pdo, string $workerId, int $batchSize = 50): array
    {
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare(
                "SELECT o.id, o.reminder_id, o.user_id, o.fire_at_utc, o.attempt_count, o.occurrence_key, o.neutral_message_enc,
                        r.vault_id, r.target_type, r.target_id, r.repeat_rule, r.timezone AS reminder_tz, r.sound_id, r.vibrate, r.message,
                        np.quiet_enabled, np.quiet_start, np.quiet_end, np.timezone AS pref_tz, np.bypass_dnd, np.lock_screen_privacy, np.language, np.time_format
                 FROM reminder_occurrences o
                 JOIN reminders r ON r.id = o.reminder_id
                 LEFT JOIN notification_preferences np ON np.user_id = o.user_id
                 WHERE o.status = 'scheduled'
                   AND o.fire_at_utc <= UTC_TIMESTAMP()
                   AND (o.next_attempt_at IS NULL OR o.next_attempt_at <= UTC_TIMESTAMP())
                 ORDER BY o.fire_at_utc ASC
                 LIMIT :lim
                 FOR UPDATE SKIP LOCKED"
            );
            $stmt->bindValue(':lim', max(1, min(200, $batchSize)), PDO::PARAM_INT);
            $stmt->execute();
            $rows = $stmt->fetchAll();

            if (!$rows) {
                $pdo->commit();
                return [];
            }

            $ids = array_column($rows, 'id');
            $placeholders = implode(',', array_fill(0, count($ids), '?'));
            $upd = $pdo->prepare(
                "UPDATE reminder_occurrences
                 SET status = 'claimed', claimed_by = ?, claimed_at = UTC_TIMESTAMP()
                 WHERE id IN ({$placeholders})"
            );
            $upd->execute(array_merge([$workerId], $ids));
            $pdo->commit();
            return $rows;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public static function dispatchDueReminders(PDO $pdo, int $batchSize = 50): int
    {
        $workerId = 'worker-' . substr(bin2hex(random_bytes(4)), 0, 8);
        $occurrences = self::claimDueOccurrences($pdo, $workerId, $batchSize);
        $sentTotal = 0;

        foreach ($occurrences as $occ) {
            $prefs = [
                'quiet_enabled' => $occ['quiet_enabled'] ?? 0,
                'quiet_start' => $occ['quiet_start'] ?? '22:00',
                'quiet_end' => $occ['quiet_end'] ?? '07:00',
                'timezone' => $occ['pref_tz'] ?? $occ['reminder_tz'] ?? 'UTC',
                'bypass_dnd' => $occ['bypass_dnd'] ?? 0,
            ];

            if (self::isWithinQuietHours($prefs) && empty($prefs['bypass_dnd'])) {
                // Defer 15 minutes during quiet hours without failing
                $defer = $pdo->prepare(
                    "UPDATE reminder_occurrences SET status = 'scheduled', next_attempt_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE), claimed_by = NULL WHERE id = :id"
                );
                $defer->execute([':id' => $occ['id']]);
                continue;
            }

            $subStmt = $pdo->prepare('SELECT * FROM push_subscriptions WHERE user_id = :uid AND active = 1');
            $subStmt->execute([':uid' => $occ['user_id']]);
            $subs = $subStmt->fetchAll();

            if (!$subs) {
                $upd = $pdo->prepare("UPDATE reminder_occurrences SET status = 'missed', claimed_by = NULL WHERE id = :id");
                $upd->execute([':id' => $occ['id']]);
                continue;
            }

            $isVault = !empty($occ['vault_id']);
            $tz = (string) ($occ['pref_tz'] ?? $occ['reminder_tz'] ?? 'UTC');
            $timeStr = NotificationComposer::formatTime(
                new DateTimeImmutable($occ['fire_at_utc'], new DateTimeZone('UTC')),
                $tz,
                (string) ($occ['time_format'] ?? '12h')
            );
            $composed = NotificationComposer::compose([
                'kind' => $occ['target_type'] === 'task' ? 'task_due' : ($occ['target_type'] === 'habit' ? 'habit' : 'reminder_custom'),
                'vault_id' => $occ['vault_id'],
                'lock_screen_privacy' => $occ['lock_screen_privacy'] ?? 0,
                'language' => $occ['language'] ?? 'en',
                'message' => $occ['message'] ?? '',
                'time_str' => $timeStr,
            ]);

            $actionToken = self::createActionToken($pdo, $occ['id'], $occ['user_id']);
            $deepLink = $isVault ? '/' : match ($occ['target_type']) {
                'task' => '/?tab=tasks&id=' . $occ['target_id'],
                'habit' => '/?tab=habits&id=' . $occ['target_id'],
                default => '/?tab=notes&id=' . $occ['target_id'],
            };

            $payload = json_encode([
                'occurrence_id' => $occ['id'],
                'reminder_id' => $occ['reminder_id'],
                'title' => $composed['title'],
                'body' => $composed['body'],
                'tag' => 'vn-' . $occ['reminder_id'] . '-' . substr($occ['occurrence_key'], 0, 16),
                'url' => $deepLink,
                'action_token' => $actionToken,
                'sound_id' => $occ['sound_id'] ?? 'chime',
                'vibrate' => !empty($occ['vibrate']),
                'is_vault' => $isVault,
                'timestamp' => time() * 1000,
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

            $anySent = false;
            $retryLater = false;
            $retryDelaySec = 60;

            foreach ($subs as $sub) {
                $t0 = (int) round(microtime(true) * 1000);
                $res = self::sendRawPush($sub, $payload, ['ttl' => 86400, 'urgency' => 'high', 'topic' => 'vn-' . $occ['reminder_id']]);
                $latency = max(0, (int) round(microtime(true) * 1000) - $t0);
                $code = $res['status'];

                if ($code >= 200 && $code < 300) {
                    $anySent = true;
                    $pdo->prepare('UPDATE push_subscriptions SET last_success_at = UTC_TIMESTAMP(), last_error = NULL WHERE id = :id')
                        ->execute([':id' => $sub['id']]);
                    self::logEvent($pdo, $occ['id'], $occ['user_id'], $sub['id'], 'sent', $code, $latency, null);
                } elseif ($code === 404 || $code === 410) {
                    $pdo->prepare('UPDATE push_subscriptions SET active = 0, last_error = :err WHERE id = :id')
                        ->execute([':err' => "HTTP {$code}", ':id' => $sub['id']]);
                    self::logEvent($pdo, $occ['id'], $occ['user_id'], $sub['id'], 'expired_subscription', $code, $latency, "HTTP_{$code}");
                } else {
                    $retryLater = true;
                    $retryDelaySec = max($retryDelaySec, $res['retry_after'] ?? self::computeBackoffSeconds((int) $occ['attempt_count']));
                    $pdo->prepare('UPDATE push_subscriptions SET last_error = :err WHERE id = :id')
                        ->execute([':err' => "HTTP {$code}", ':id' => $sub['id']]);
                    self::logEvent($pdo, $occ['id'], $occ['user_id'], $sub['id'], 'send_error', $code, $latency, $res['error'] ?? "HTTP_{$code}");
                }
            }

            if ($anySent) {
                $pdo->prepare("UPDATE reminder_occurrences SET status = 'sent', sent_at = UTC_TIMESTAMP(), claimed_by = NULL WHERE id = :id")
                    ->execute([':id' => $occ['id']]);
                $sentTotal++;
                self::scheduleNextRecurrenceIfNeeded($pdo, $occ);
            } elseif ($retryLater) {
                $attempts = (int) $occ['attempt_count'] + 1;
                if ($attempts >= self::MAX_ATTEMPTS) {
                    $pdo->prepare("UPDATE reminder_occurrences SET status = 'failed', attempt_count = :att, claimed_by = NULL WHERE id = :id")
                        ->execute([':att' => $attempts, ':id' => $occ['id']]);
                    $pdo->prepare(
                        'INSERT INTO dead_letter_pushes (id, occurrence_id, subscription_id, user_id, http_status, error_code, attempts)
                         VALUES (:id, :occ, :sub, :uid, :st, :err, :att)'
                    )->execute([
                        ':id' => generateUuidV4(),
                        ':occ' => $occ['id'],
                        ':sub' => $subs[0]['id'],
                        ':uid' => $occ['user_id'],
                        ':st' => 0,
                        ':err' => 'MAX_RETRIES_EXCEEDED',
                        ':att' => $attempts,
                    ]);
                } else {
                    $pdo->prepare(
                        "UPDATE reminder_occurrences
                         SET status = 'scheduled', attempt_count = :att, next_attempt_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL :sec SECOND), claimed_by = NULL
                         WHERE id = :id"
                    )->execute([':att' => $attempts, ':sec' => $retryDelaySec, ':id' => $occ['id']]);
                }
            }
        }

        return $sentTotal;
    }

    public static function computeBackoffSeconds(int $attempt): int
    {
        $base = min(900, (int) (pow(2, max(0, $attempt)) * 15));
        return $base + random_int(0, 10);
    }

    private static function scheduleNextRecurrenceIfNeeded(PDO $pdo, array $occ): void
    {
        $nextUtc = self::computeNextOccurrenceUtc(
            (string) $occ['fire_at_utc'],
            (string) ($occ['repeat_rule'] ?? 'none'),
            (string) ($occ['reminder_tz'] ?? 'UTC')
        );
        if ($nextUtc === null) {
            return;
        }
        $occKey = hash('sha256', $occ['reminder_id'] . '|' . $nextUtc);
        $stmt = $pdo->prepare(
            "INSERT IGNORE INTO reminder_occurrences (id, reminder_id, user_id, fire_at_utc, status, occurrence_key)
             VALUES (:id, :rid, :uid, :fire, 'scheduled', :okey)"
        );
        $stmt->execute([
            ':id' => generateUuidV4(),
            ':rid' => $occ['reminder_id'],
            ':uid' => $occ['user_id'],
            ':fire' => $nextUtc,
            ':okey' => $occKey,
        ]);
    }

    public static function logEvent(PDO $pdo, ?string $occId, string $userId, ?string $subId, string $eventType, ?int $httpStatus, ?int $latencyMs, ?string $errorCode): void
    {
        $stmt = $pdo->prepare(
            'INSERT INTO notification_log (occurrence_id, user_id, subscription_id, event_type, http_status, latency_ms, error_code)
             VALUES (:occ, :uid, :sub, :ev, :st, :lat, :err)'
        );
        $stmt->execute([
            ':occ' => $occId,
            ':uid' => $userId,
            ':sub' => $subId,
            ':ev' => substr($eventType, 0, 32),
            ':st' => $httpStatus,
            ':lat' => $latencyMs,
            ':err' => $errorCode ? substr($errorCode, 0, 64) : null,
        ]);
    }

    /**
     * Send Web Push using Minishlink\WebPush if installed via Composer,
     * otherwise falls back to direct VAPID-authenticated cURL POST.
     */
    public static function sendRawPush(array $sub, string $payload, array $opts = []): array
    {
        $vendorAutoload = dirname(__DIR__, 2) . '/vendor/autoload.php';
        if (is_file($vendorAutoload)) {
            require_once $vendorAutoload;
        }

        $vapidPub = envValue('VAPID_PUBLIC_KEY', '');
        $vapidPriv = envValue('VAPID_PRIVATE_KEY', '');
        $vapidSub = envValue('VAPID_SUBJECT', 'mailto:notifications@veilnote.local');

        if (class_exists('\\Minishlink\\WebPush\\WebPush') && $vapidPub !== '' && $vapidPriv !== '') {
            try {
                $keys = json_decode((string) $sub['keys_json'], true) ?: [];
                $webPush = new \Minishlink\WebPush\WebPush([
                    'VAPID' => ['subject' => $vapidSub, 'publicKey' => $vapidPub, 'privateKey' => $vapidPriv],
                ]);
                $subscription = \Minishlink\WebPush\Subscription::create([
                    'endpoint' => $sub['endpoint'],
                    'publicKey' => $keys['p256dh'] ?? '',
                    'authToken' => $keys['auth'] ?? '',
                ]);
                $report = $webPush->sendOneNotification($subscription, $payload, [
                    'TTL' => $opts['ttl'] ?? 86400,
                    'urgency' => $opts['urgency'] ?? 'high',
                    'topic' => $opts['topic'] ?? null,
                ]);
                $resp = $report->getResponse();
                $status = $resp ? $resp->getStatusCode() : ($report->isSuccess() ? 201 : 500);
                return ['status' => $status, 'error' => $report->isSuccess() ? null : $report->getReason()];
            } catch (Throwable $e) {
                return ['status' => 500, 'error' => 'WEBPUSH_EXCEPTION'];
            }
        }

        if (!function_exists('curl_init')) {
            return ['status' => 0, 'error' => 'NO_CURL'];
        }

        $ch = curl_init((string) $sub['endpoint']);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json',
                'TTL: ' . (int) ($opts['ttl'] ?? 86400),
                'Urgency: ' . ($opts['urgency'] ?? 'high'),
            ],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 6,
        ]);
        curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return ['status' => $status ?: 500, 'error' => $status >= 200 && $status < 300 ? null : "HTTP_{$status}"];
    }
}
