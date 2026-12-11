<?php
declare(strict_types=1);

/**
 * In-App Notification Center & Web Push Dispatcher
 */
final class Notification
{
    public const DEFAULT_TOGGLES = [
        'friend_request' => true,
        'friend_accepted' => true,
        'shared_item' => true,
        'like' => true,
        'comment' => true,
        'nudge' => true,
        'streak_milestone' => true,
        'system' => true,
    ];

    public static function create(PDO $pdo, string $userId, string $type, ?string $actorId, array $payload): void
    {
        $prefs = self::getPreferences($pdo, $userId);
        $toggles = $prefs['toggles'] ?? self::DEFAULT_TOGGLES;
        if (array_key_exists($type, $toggles) && !$toggles[$type]) {
            return;
        }

        $id = generateUuidV4();
        $stmt = $pdo->prepare(
            'INSERT INTO notifications (id, user_id, type, actor_id, payload)
             VALUES (:id, :uid, :type, :aid, :payload)'
        );
        $stmt->execute([
            ':id' => $id,
            ':uid' => $userId,
            ':type' => $type,
            ':aid' => $actorId,
            ':payload' => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ]);

        // Respect quiet hours for Web Push
        if (!self::isQuietHoursNow($prefs)) {
            self::dispatchPush($pdo, $userId, [
                'id' => $id,
                'title' => 'Veilnote',
                'body' => (string) ($payload['text'] ?? 'New social update'),
                'target_type' => 'social',
                'target_id' => $id,
            ]);
        }
    }

    public static function listForUser(PDO $pdo, string $userId, ?string $since = null, int $limit = 30): array
    {
        $sql = 'SELECT n.*, up.username AS actor_username, up.display_name AS actor_display_name, up.avatar_path AS actor_avatar
                FROM notifications n
                LEFT JOIN user_profiles up ON up.user_id = n.actor_id
                WHERE n.user_id = :uid';
        $params = [':uid' => $userId];
        if ($since !== null && $since !== '') {
            $sql .= ' AND n.created_at > :since';
            $params[':since'] = $since;
        }
        $sql .= ' ORDER BY n.created_at DESC LIMIT ' . max(1, min(100, $limit));

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['payload'] = $r['payload'] ? json_decode((string) $r['payload'], true) : [];
        }
        return $rows;
    }

    public static function markRead(PDO $pdo, string $userId, array $ids = []): void
    {
        if ($ids === []) {
            $stmt = $pdo->prepare('UPDATE notifications SET read_at = NOW() WHERE user_id = :uid AND read_at IS NULL');
            $stmt->execute([':uid' => $userId]);
            return;
        }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $stmt = $pdo->prepare("UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND id IN ({$placeholders})");
        $stmt->execute(array_merge([$userId], $ids));
    }

    public static function getPreferences(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare('SELECT * FROM notification_preferences WHERE user_id = :uid LIMIT 1');
        $stmt->execute([':uid' => $userId]);
        $row = $stmt->fetch();
        if ($row) {
            $row['toggles'] = array_merge(self::DEFAULT_TOGGLES, json_decode((string) $row['toggles'], true) ?: []);
            return $row;
        }
        return [
            'user_id' => $userId,
            'toggles' => self::DEFAULT_TOGGLES,
            'quiet_start' => '22:00',
            'quiet_end' => '07:00',
            'quiet_enabled' => 0,
            'timezone' => 'UTC',
        ];
    }

    public static function updatePreferences(PDO $pdo, string $userId, array $data): array
    {
        $current = self::getPreferences($pdo, $userId);
        $toggles = array_merge($current['toggles'], is_array($data['toggles'] ?? null) ? $data['toggles'] : []);
        $quietEnabled = isset($data['quiet_enabled']) ? (!empty($data['quiet_enabled']) ? 1 : 0) : (int) $current['quiet_enabled'];
        $quietStart = preg_match('/^\d{2}:\d{2}$/', (string) ($data['quiet_start'] ?? '')) ? (string) $data['quiet_start'] : (string) $current['quiet_start'];
        $quietEnd = preg_match('/^\d{2}:\d{2}$/', (string) ($data['quiet_end'] ?? '')) ? (string) $data['quiet_end'] : (string) $current['quiet_end'];

        $stmt = $pdo->prepare(
            'INSERT INTO notification_preferences (user_id, toggles, quiet_start, quiet_end, quiet_enabled)
             VALUES (:uid, :tog, :qs, :qe, :qen)
             ON DUPLICATE KEY UPDATE toggles = :tog2, quiet_start = :qs2, quiet_end = :qe2, quiet_enabled = :qen2'
        );
        $json = json_encode($toggles);
        $stmt->execute([
            ':uid' => $userId,
            ':tog' => $json,
            ':qs' => $quietStart,
            ':qe' => $quietEnd,
            ':qen' => $quietEnabled,
            ':tog2' => $json,
            ':qs2' => $quietStart,
            ':qe2' => $quietEnd,
            ':qen2' => $quietEnabled,
        ]);
        return self::getPreferences($pdo, $userId);
    }

    private static function isQuietHoursNow(array $prefs): bool
    {
        if (empty($prefs['quiet_enabled'])) {
            return false;
        }
        $now = date('H:i');
        $start = (string) ($prefs['quiet_start'] ?? '22:00');
        $end = (string) ($prefs['quiet_end'] ?? '07:00');
        if ($start <= $end) {
            return $now >= $start && $now < $end;
        }
        return $now >= $start || $now < $end;
    }

    private static function dispatchPush(PDO $pdo, string $userId, array $payload): void
    {
        $vapidPub = envValue('VAPID_PUBLIC_KEY', '');
        $vapidPriv = envValue('VAPID_PRIVATE_KEY', '');
        if ($vapidPub === '' || $vapidPriv === '' || !function_exists('curl_init')) {
            return;
        }
        $stmt = $pdo->prepare('SELECT endpoint FROM push_subscriptions WHERE user_id = :uid');
        $stmt->execute([':uid' => $userId]);
        $subs = $stmt->fetchAll();
        $json = json_encode($payload, JSON_UNESCAPED_UNICODE);
        foreach ($subs as $sub) {
            $ch = curl_init($sub['endpoint']);
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $json,
                CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'TTL: 60'],
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 3,
            ]);
            curl_exec($ch);
            curl_close($ch);
        }
    }
}
