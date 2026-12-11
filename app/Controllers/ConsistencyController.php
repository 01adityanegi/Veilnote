<?php
declare(strict_types=1);

/**
 * Friend Consistency View, Calm Activity Feed, Cheers & Accountability Partner
 */
final class ConsistencyController
{
    public static function friendConsistency(PDO $pdo, string $viewerId, string $friendId): void
    {
        if (PolicyService::isBlocked($pdo, $viewerId, $friendId)) {
            jsonError('NOT_FOUND', 'Friend not found.', 404);
        }
        if ($viewerId !== $friendId && !PolicyService::isFriend($pdo, $viewerId, $friendId)) {
            jsonError('FORBIDDEN', 'You must be friends to view consistency stats.', 403);
        }

        $profile = UserProfile::findByUserId($pdo, $friendId);
        if (!$profile) {
            jsonError('NOT_FOUND', 'Profile not found.', 404);
        }
        $priv = UserProfile::getPrivacySettings($pdo, $friendId);

        $canStreaks = PolicyService::canAccessConsistencyField($pdo, $friendId, $viewerId, (string) $priv['streak_visibility']);
        $canHabits = PolicyService::canAccessConsistencyField($pdo, $friendId, $viewerId, (string) $priv['habit_visibility']);
        $canRing = PolicyService::canAccessConsistencyField($pdo, $friendId, $viewerId, (string) $priv['ring_visibility']);
        $canTasks = PolicyService::canAccessConsistencyField($pdo, $friendId, $viewerId, (string) $priv['task_count_visibility']);

        $out = [
            'ok' => true,
            'profile' => [
                'user_id' => $profile['user_id'],
                'username' => $profile['username'],
                'display_name' => $profile['display_name'],
                'avatar_path' => $profile['avatar_path'],
            ],
            'streaks' => null,
            'habits' => null,
            'ring' => null,
            'heatmap_30d' => null,
            'tasks_completed_week' => null,
        ];

        if ($canStreaks) {
            $out['streaks'] = [
                'best_streak' => (int) $profile['best_streak'],
                'level' => (int) $profile['level'],
                'total_points' => (int) $profile['total_points'],
            ];
        }

        if ($canHabits) {
            $hStmt = $pdo->prepare(
                "SELECT h.id, h.name, h.color,
                        (SELECT COUNT(*) FROM habit_logs hl WHERE hl.habit_id = h.id AND hl.status = 'done') AS total_done
                 FROM habits h
                 WHERE h.user_id = :uid AND h.vault_id IS NULL AND h.deleted_at IS NULL
                   AND h.archived = 0 AND h.visible_to_friends = 1
                 ORDER BY h.created_at ASC"
            );
            $hStmt->execute([':uid' => $friendId]);
            $out['habits'] = $hStmt->fetchAll();
        }

        if ($canRing) {
            $today = date('Y-m-d');
            $totalStmt = $pdo->prepare(
                'SELECT COUNT(*) FROM habits WHERE user_id = :uid AND vault_id IS NULL AND deleted_at IS NULL AND archived = 0 AND visible_to_friends = 1'
            );
            $totalStmt->execute([':uid' => $friendId]);
            $totalVisible = (int) $totalStmt->fetchColumn();

            $doneStmt = $pdo->prepare(
                "SELECT COUNT(DISTINCT hl.habit_id)
                 FROM habit_logs hl
                 JOIN habits h ON h.id = hl.habit_id
                 WHERE hl.user_id = :uid AND hl.log_date = :d AND hl.status = 'done'
                   AND h.vault_id IS NULL AND h.visible_to_friends = 1"
            );
            $doneStmt->execute([':uid' => $friendId, ':d' => $today]);
            $doneToday = (int) $doneStmt->fetchColumn();

            $out['ring'] = [
                'done' => $doneToday,
                'total' => $totalVisible,
                'pct' => $totalVisible > 0 ? (int) round(($doneToday / $totalVisible) * 100) : 0,
            ];

            $hmStmt = $pdo->prepare(
                "SELECT hl.log_date, COUNT(*) AS done_count
                 FROM habit_logs hl
                 JOIN habits h ON h.id = hl.habit_id
                 WHERE hl.user_id = :uid AND hl.status = 'done'
                   AND h.vault_id IS NULL AND h.visible_to_friends = 1
                   AND hl.log_date >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
                 GROUP BY hl.log_date
                 ORDER BY hl.log_date ASC"
            );
            $hmStmt->execute([':uid' => $friendId]);
            $out['heatmap_30d'] = $hmStmt->fetchAll();
        }

        if ($canTasks) {
            // Numbers only, never task text or vault tasks
            $tStmt = $pdo->prepare(
                'SELECT COUNT(*) FROM tasks t
                 JOIN notes n ON n.id = t.note_id
                 WHERE t.user_id = :uid AND t.done = 1 AND t.deleted_at IS NULL
                   AND n.vault_id IS NULL
                   AND t.done_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)'
            );
            $tStmt->execute([':uid' => $friendId]);
            $out['tasks_completed_week'] = (int) $tStmt->fetchColumn();
        }

        jsonResponse($out);
    }

    public static function feed(PDO $pdo, string $userId): void
    {
        $limit = max(5, min(30, (int) ($_GET['limit'] ?? 20)));
        $before = isset($_GET['before']) && $_GET['before'] !== '' ? (string) $_GET['before'] : null;

        $sql = "SELECT afi.*, up.username AS actor_username, up.display_name AS actor_display_name, up.avatar_path AS actor_avatar,
                       ps.activity_visibility,
                       (SELECT COUNT(*) FROM streak_cheers sc WHERE sc.feed_item_id = afi.id) AS cheer_count,
                       EXISTS(SELECT 1 FROM streak_cheers sc2 WHERE sc2.feed_item_id = afi.id AND sc2.sender_id = :uid_ch) AS cheered_by_me
                FROM activity_feed_items afi
                JOIN friendships f ON f.user_id = :uid_f AND f.friend_id = afi.actor_id AND f.status = 'accepted'
                JOIN user_profiles up ON up.user_id = afi.actor_id
                LEFT JOIN privacy_settings ps ON ps.user_id = afi.actor_id
                WHERE NOT EXISTS (
                    SELECT 1 FROM user_blocks ub
                    WHERE (ub.blocker_id = :uid_b1 AND ub.blocked_id = afi.actor_id)
                       OR (ub.blocker_id = afi.actor_id AND ub.blocked_id = :uid_b2)
                )
                  AND NOT EXISTS (
                    SELECT 1 FROM user_mutes um WHERE um.muter_id = :uid_m AND um.muted_id = afi.actor_id
                  )
                  AND NOT EXISTS (
                    SELECT 1 FROM feed_hidden_items fhi WHERE fhi.user_id = :uid_h AND fhi.feed_item_id = afi.id
                  )";
        $params = [
            ':uid_ch' => $userId,
            ':uid_f' => $userId,
            ':uid_b1' => $userId,
            ':uid_b2' => $userId,
            ':uid_m' => $userId,
            ':uid_h' => $userId,
        ];
        if ($before !== null) {
            $sql .= ' AND afi.created_at < :before';
            $params[':before'] = $before;
        }
        $sql .= ' ORDER BY afi.created_at DESC LIMIT ' . $limit;

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        $visible = [];
        foreach ($rows as $r) {
            $vis = (string) ($r['activity_visibility'] ?? 'nobody');
            if (!PolicyService::canAccessConsistencyField($pdo, $r['actor_id'], $userId, $vis)) {
                continue;
            }
            $r['meta'] = $r['meta'] ? json_decode((string) $r['meta'], true) : [];
            $r['cheered_by_me'] = (bool) $r['cheered_by_me'];
            $r['cheer_count'] = (int) $r['cheer_count'];
            unset($r['activity_visibility']);
            $visible[] = $r;
        }

        $nextCursor = count($visible) > 0 ? $visible[count($visible) - 1]['created_at'] : null;
        jsonResponse(['ok' => true, 'items' => $visible, 'next_cursor' => $nextCursor]);
    }

    public static function hideFeedItem(PDO $pdo, string $userId, string $itemId): void
    {
        $pdo->prepare('INSERT IGNORE INTO feed_hidden_items (user_id, feed_item_id) VALUES (:uid, :fid)')
            ->execute([':uid' => $userId, ':fid' => $itemId]);
        jsonResponse(['ok' => true]);
    }

    public static function cheer(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $itemId = trim((string) ($body['feed_item_id'] ?? ''));
        $stmt = $pdo->prepare('SELECT actor_id FROM activity_feed_items WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $itemId]);
        $actorId = $stmt->fetchColumn();
        if (!$actorId) {
            jsonError('NOT_FOUND', 'Feed item not found.', 404);
        }
        if ($actorId === $userId) {
            jsonError('INVALID_TARGET', 'You cannot cheer your own item.', 422);
        }
        if (!PolicyService::isFriend($pdo, $userId, (string) $actorId)) {
            jsonError('FORBIDDEN', 'Friends only.', 403);
        }

        $ins = $pdo->prepare(
            'INSERT IGNORE INTO streak_cheers (id, sender_id, recipient_id, feed_item_id) VALUES (:id, :s, :r, :f)'
        );
        $ins->execute([':id' => generateUuidV4(), ':s' => $userId, ':r' => $actorId, ':f' => $itemId]);
        if ($ins->rowCount() > 0) {
            $sender = UserProfile::findByUserId($pdo, $userId);
            $name = $sender['display_name'] ?? 'A friend';
            Notification::create($pdo, (string) $actorId, 'streak_milestone', $userId, [
                'text' => "{$name} cheered your milestone!",
            ]);
        }
        jsonResponse(['ok' => true]);
    }

    public static function setAccountabilityPartner(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $partnerId = isset($body['partner_id']) && $body['partner_id'] !== '' ? trim((string) $body['partner_id']) : null;
        if ($partnerId !== null && !PolicyService::isFriend($pdo, $userId, $partnerId)) {
            jsonError('FRIENDS_ONLY', 'Accountability partner must be an accepted friend.', 403);
        }
        UserProfile::getPrivacySettings($pdo, $userId);
        $pdo->prepare('UPDATE privacy_settings SET accountability_partner_id = :pid WHERE user_id = :uid')
            ->execute([':pid' => $partnerId, ':uid' => $userId]);
        jsonResponse(['ok' => true, 'accountability_partner_id' => $partnerId]);
    }
}
