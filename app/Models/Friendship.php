<?php
declare(strict_types=1);

/**
 * Mutual Friendship, Block, Mute, Close Friends, Invite & Nudge Model
 */
final class Friendship
{
    public const MAX_FRIENDS = 500;
    public const MAX_PENDING_OUTGOING = 20;

    public static function countFriends(PDO $pdo, string $userId): int
    {
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM friendships WHERE user_id = :uid AND status = 'accepted'");
        $stmt->execute([':uid' => $userId]);
        return (int) $stmt->fetchColumn();
    }

    public static function countPendingOutgoing(PDO $pdo, string $userId): int
    {
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM friendships WHERE user_id = :uid AND status = 'pending' AND requested_by = :uid2");
        $stmt->execute([':uid' => $userId, ':uid2' => $userId]);
        return (int) $stmt->fetchColumn();
    }

    public static function mutualFriendsCount(PDO $pdo, string $userA, string $userB): int
    {
        $stmt = $pdo->prepare(
            "SELECT COUNT(*) FROM friendships f1
             JOIN friendships f2 ON f1.friend_id = f2.friend_id
             WHERE f1.user_id = :a AND f1.status = 'accepted'
               AND f2.user_id = :b AND f2.status = 'accepted'"
        );
        $stmt->execute([':a' => $userA, ':b' => $userB]);
        return (int) $stmt->fetchColumn();
    }

    public static function listFriends(PDO $pdo, string $userId, string $query = ''): array
    {
        $sql = "SELECT f.friend_id AS user_id, up.username, up.display_name, up.avatar_path,
                       up.level, up.total_points, up.best_streak, f.accepted_at,
                       CASE WHEN ps.show_online_status = 1 AND u.last_login_at >= DATE_SUB(NOW(), INTERVAL 15 MINUTE) THEN 1 ELSE 0 END AS is_online_recently,
                       EXISTS(
                         SELECT 1 FROM friend_group_members fgm
                         JOIN friend_groups fg ON fg.id = fgm.group_id
                         WHERE fg.owner_id = :uid_cf AND fgm.friend_id = f.friend_id
                       ) AS is_close_friend
                FROM friendships f
                JOIN users u ON u.id = f.friend_id
                JOIN user_profiles up ON up.user_id = f.friend_id
                LEFT JOIN privacy_settings ps ON ps.user_id = f.friend_id
                WHERE f.user_id = :uid AND f.status = 'accepted'
                  AND NOT EXISTS (
                    SELECT 1 FROM user_blocks ub
                    WHERE (ub.blocker_id = :uid_b1 AND ub.blocked_id = f.friend_id)
                       OR (ub.blocker_id = f.friend_id AND ub.blocked_id = :uid_b2)
                  )";
        $params = [
            ':uid_cf' => $userId,
            ':uid' => $userId,
            ':uid_b1' => $userId,
            ':uid_b2' => $userId,
        ];
        if ($query !== '') {
            $sql .= ' AND (up.username_lower LIKE :q1 OR up.display_name LIKE :q2)';
            $params[':q1'] = '%' . strtolower($query) . '%';
            $params[':q2'] = '%' . $query . '%';
        }
        $sql .= ' ORDER BY up.display_name ASC';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        foreach ($rows as &$r) {
            $r['mutual_count'] = self::mutualFriendsCount($pdo, $userId, $r['user_id']);
            $r['is_online_recently'] = (bool) $r['is_online_recently'];
            $r['is_close_friend'] = (bool) $r['is_close_friend'];
        }
        return $rows;
    }

    public static function listPending(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare(
            "SELECT f.id, f.friend_id AS other_user_id, f.requested_by, f.message, f.created_at,
                    up.username, up.display_name, up.avatar_path
             FROM friendships f
             JOIN user_profiles up ON up.user_id = f.friend_id
             WHERE f.user_id = :uid AND f.status = 'pending'
             ORDER BY f.created_at DESC"
        );
        $stmt->execute([':uid' => $userId]);
        $rows = $stmt->fetchAll();

        $incoming = [];
        $outgoing = [];
        foreach ($rows as $r) {
            $r['mutual_count'] = self::mutualFriendsCount($pdo, $userId, $r['other_user_id']);
            if ($r['requested_by'] === $userId) {
                $outgoing[] = $r;
            } else {
                $incoming[] = $r;
            }
        }
        return ['incoming' => $incoming, 'outgoing' => $outgoing];
    }

    public static function suggestions(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare(
            "SELECT f2.friend_id AS user_id, up.username, up.display_name, up.avatar_path,
                    COUNT(*) AS mutual_count
             FROM friendships f1
             JOIN friendships f2 ON f1.friend_id = f2.user_id AND f2.status = 'accepted'
             JOIN user_profiles up ON up.user_id = f2.friend_id
             WHERE f1.user_id = :uid1 AND f1.status = 'accepted'
               AND f2.friend_id != :uid2
               AND NOT EXISTS (
                 SELECT 1 FROM friendships f3 WHERE f3.user_id = :uid3 AND f3.friend_id = f2.friend_id
               )
               AND NOT EXISTS (
                 SELECT 1 FROM user_blocks ub
                 WHERE (ub.blocker_id = :uid4 AND ub.blocked_id = f2.friend_id)
                    OR (ub.blocker_id = f2.friend_id AND ub.blocked_id = :uid5)
               )
             GROUP BY f2.friend_id, up.username, up.display_name, up.avatar_path
             ORDER BY mutual_count DESC
             LIMIT 15"
        );
        $stmt->execute([
            ':uid1' => $userId,
            ':uid2' => $userId,
            ':uid3' => $userId,
            ':uid4' => $userId,
            ':uid5' => $userId,
        ]);
        return $stmt->fetchAll();
    }

    public static function sendRequest(PDO $pdo, string $senderId, string $targetId, string $message = ''): void
    {
        if ($senderId === $targetId) {
            jsonError('INVALID_FRIEND', 'You cannot add yourself.', 422);
        }
        if (PolicyService::isBlocked($pdo, $senderId, $targetId)) {
            jsonError('NOT_FOUND', 'User not found.', 404);
        }
        if (self::countFriends($pdo, $senderId) >= self::MAX_FRIENDS) {
            jsonError('FRIEND_LIMIT', 'Maximum 500 friends reached.', 422);
        }
        if (self::countFriends($pdo, $targetId) >= self::MAX_FRIENDS) {
            jsonError('TARGET_FRIEND_LIMIT', 'This user has reached the maximum friend limit.', 422);
        }
        if (self::countPendingOutgoing($pdo, $senderId) >= self::MAX_PENDING_OUTGOING) {
            jsonError('PENDING_LIMIT', 'Maximum 20 pending outgoing requests allowed.', 422);
        }

        $chk = $pdo->prepare('SELECT status FROM friendships WHERE user_id = :u AND friend_id = :f LIMIT 1');
        $chk->execute([':u' => $senderId, ':f' => $targetId]);
        $existing = $chk->fetch();
        if ($existing) {
            if ($existing['status'] === 'accepted') {
                jsonError('ALREADY_FRIENDS', 'You are already friends.', 409);
            }
            jsonError('REQUEST_EXISTS', 'A friend request already exists.', 409);
        }

        $cleanMsg = mb_substr(trim($message), 0, 140);
        $pdo->beginTransaction();
        try {
            $ins = $pdo->prepare(
                "INSERT INTO friendships (id, user_id, friend_id, status, requested_by, message)
                 VALUES (:id, :u, :f, 'pending', :req, :msg)"
            );
            $ins->execute([':id' => generateUuidV4(), ':u' => $senderId, ':f' => $targetId, ':req' => $senderId, ':msg' => $cleanMsg]);
            $ins->execute([':id' => generateUuidV4(), ':u' => $targetId, ':f' => $senderId, ':req' => $senderId, ':msg' => $cleanMsg]);
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    public static function acceptRequest(PDO $pdo, string $userId, string $requesterId): void
    {
        $chk = $pdo->prepare(
            "SELECT status, requested_by FROM friendships WHERE user_id = :u AND friend_id = :r LIMIT 1"
        );
        $chk->execute([':u' => $userId, ':r' => $requesterId]);
        $row = $chk->fetch();
        if (!$row || $row['status'] !== 'pending' || $row['requested_by'] !== $requesterId) {
            jsonError('NOT_FOUND', 'Pending friend request not found.', 404);
        }
        if (self::countFriends($pdo, $userId) >= self::MAX_FRIENDS) {
            jsonError('FRIEND_LIMIT', 'Maximum 500 friends reached.', 422);
        }

        $upd = $pdo->prepare(
            "UPDATE friendships SET status = 'accepted', accepted_at = NOW()
             WHERE (user_id = :u1 AND friend_id = :r1) OR (user_id = :r2 AND friend_id = :u2)"
        );
        $upd->execute([':u1' => $userId, ':r1' => $requesterId, ':r2' => $requesterId, ':u2' => $userId]);
    }

    public static function removeRelation(PDO $pdo, string $userId, string $otherId): void
    {
        $del = $pdo->prepare(
            'DELETE FROM friendships WHERE (user_id = :u1 AND friend_id = :o1) OR (user_id = :o2 AND friend_id = :u2)'
        );
        $del->execute([':u1' => $userId, ':o1' => $otherId, ':o2' => $otherId, ':u2' => $userId]);
    }
}
