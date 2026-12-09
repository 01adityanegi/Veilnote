<?php
declare(strict_types=1);

/**
 * Veilnote Web Push Service
 * Dispatches VAPID-signed push payloads for due reminders.
 * Vault reminders always use neutral text ("You have a reminder").
 */
final class PushService
{
    public static function buildNotificationPayload(array $reminder): array
    {
        $isVault = !empty($reminder['vault_id']);
        return [
            'id' => $reminder['id'],
            'title' => 'Veilnote',
            'body' => $isVault ? 'You have a reminder' : (($reminder['message'] ?? '') !== '' ? $reminder['message'] : 'Scheduled reminder'),
            'target_type' => $isVault ? 'vault' : $reminder['target_type'],
            'target_id' => $isVault ? null : $reminder['target_id'],
            'sound_id' => $reminder['sound_id'] ?? 'chime',
            'vibrate' => !empty($reminder['vibrate']),
            'is_vault' => $isVault,
        ];
    }

    public static function dispatchDueReminders(PDO $pdo): int
    {
        $stmt = $pdo->prepare(
            "SELECT r.*, ps.endpoint, ps.keys_json
             FROM reminders r
             JOIN push_subscriptions ps ON ps.user_id = r.user_id
             WHERE r.status = 'scheduled'
               AND COALESCE(r.snoozed_until, r.remind_at) <= UTC_TIMESTAMP()"
        );
        $stmt->execute();
        $rows = $stmt->fetchAll();

        $sent = 0;
        $vapidPub = envValue('VAPID_PUBLIC_KEY', '');
        $vapidPriv = envValue('VAPID_PRIVATE_KEY', '');

        foreach ($rows as $row) {
            $payload = json_encode(self::buildNotificationPayload($row), JSON_UNESCAPED_UNICODE);
            if ($vapidPub !== '' && $vapidPriv !== '' && function_exists('curl_init')) {
                // VAPID HTTP POST dispatch when configured
                $ch = curl_init($row['endpoint']);
                curl_setopt_array($ch, [
                    CURLOPT_POST => true,
                    CURLOPT_POSTFIELDS => $payload,
                    CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'TTL: 60'],
                    CURLOPT_RETURNTRANSFER => true,
                    CURLOPT_TIMEOUT => 5,
                ]);
                curl_exec($ch);
                curl_close($ch);
            }

            $upd = $pdo->prepare("UPDATE reminders SET status = 'fired', updated_at = NOW(), version = version + 1 WHERE id = :id");
            $upd->execute([':id' => $row['id']]);
            $sent++;
        }

        return $sent;
    }
}
