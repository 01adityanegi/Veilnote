<?php
declare(strict_types=1);

/**
 * Shared Rituals (Group Habits) & 7/14/30-Day Challenges Controller
 */
final class ChallengeController
{
    public static function listSharedHabits(PDO $pdo, string $userId): void
    {
        $stmt = $pdo->prepare(
            'SELECT sh.* FROM shared_habits sh
             JOIN shared_habit_members shm ON shm.shared_habit_id = sh.id
             WHERE shm.user_id = :uid
             ORDER BY sh.created_at DESC'
        );
        $stmt->execute([':uid' => $userId]);
        $habits = $stmt->fetchAll();

        foreach ($habits as &$h) {
            $mStmt = $pdo->prepare(
                'SELECT shm.user_id, up.username, up.display_name,
                        (SELECT COUNT(*) FROM shared_habit_logs shl
                         WHERE shl.shared_habit_id = :hid AND shl.user_id = shm.user_id
                           AND shl.log_date >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)) AS week_count,
                        EXISTS(SELECT 1 FROM shared_habit_logs shl2
                         WHERE shl2.shared_habit_id = :hid2 AND shl2.user_id = shm.user_id AND shl2.log_date = CURDATE()) AS done_today
                 FROM shared_habit_members shm
                 JOIN user_profiles up ON up.user_id = shm.user_id
                 WHERE shm.shared_habit_id = :hid3
                 ORDER BY week_count DESC'
            );
            $mStmt->execute([':hid' => $h['id'], ':hid2' => $h['id'], ':hid3' => $h['id']]);
            $members = $mStmt->fetchAll();
            $h['members'] = $members;
            $h['group_streak'] = self::computeGroupStreak($pdo, $h['id'], count($members), (int) $h['quorum_pct']);
        }
        jsonResponse(['ok' => true, 'shared_habits' => $habits]);
    }

    public static function createSharedHabit(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $title = trim((string) ($body['title'] ?? ''));
        $quorum = max(50, min(100, (int) ($body['quorum_pct'] ?? 100)));
        $friendIds = is_array($body['friend_ids'] ?? null) ? $body['friend_ids'] : [];
        if ($title === '' || mb_strlen($title) > 120) {
            jsonError('INVALID_TITLE', 'Shared ritual title must be 1-120 characters.', 422);
        }

        $id = generateUuidV4();
        $pdo->prepare('INSERT INTO shared_habits (id, creator_id, title, quorum_pct) VALUES (:id, :cid, :t, :q)')
            ->execute([':id' => $id, ':cid' => $userId, ':t' => $title, ':q' => $quorum]);
        $pdo->prepare('INSERT INTO shared_habit_members (shared_habit_id, user_id) VALUES (:hid, :uid)')
            ->execute([':hid' => $id, ':uid' => $userId]);

        foreach (array_slice($friendIds, 0, 20) as $fid) {
            if (is_string($fid) && PolicyService::isFriend($pdo, $userId, $fid)) {
                $pdo->prepare('INSERT IGNORE INTO shared_habit_members (shared_habit_id, user_id) VALUES (:hid, :uid)')
                    ->execute([':hid' => $id, ':uid' => $fid]);
            }
        }
        jsonResponse(['ok' => true, 'id' => $id], 201);
    }

    public static function logSharedHabit(PDO $pdo, string $userId, string $habitId): void
    {
        $chk = $pdo->prepare('SELECT 1 FROM shared_habit_members WHERE shared_habit_id = :hid AND user_id = :uid LIMIT 1');
        $chk->execute([':hid' => $habitId, ':uid' => $userId]);
        if (!$chk->fetchColumn()) {
            jsonError('FORBIDDEN', 'Not a member of this shared ritual.', 403);
        }
        $pdo->prepare('INSERT IGNORE INTO shared_habit_logs (shared_habit_id, user_id, log_date) VALUES (:hid, :uid, CURDATE())')
            ->execute([':hid' => $habitId, ':uid' => $userId]);
        jsonResponse(['ok' => true]);
    }

    public static function listChallenges(PDO $pdo, string $userId): void
    {
        $stmt = $pdo->prepare(
            'SELECT c.*, cm.days_completed, cm.finished_at,
                    (cm.user_id IS NOT NULL) AS is_joined,
                    up.display_name AS creator_name
             FROM challenges c
             JOIN user_profiles up ON up.user_id = c.creator_id
             LEFT JOIN challenge_members cm ON cm.challenge_id = c.id AND cm.user_id = :uid
             WHERE c.creator_id = :uid2
                OR cm.user_id IS NOT NULL
                OR EXISTS (
                  SELECT 1 FROM friendships f
                  WHERE f.user_id = :uid3 AND f.friend_id = c.creator_id AND f.status = "accepted"
                )
             ORDER BY c.created_at DESC
             LIMIT 30'
        );
        $stmt->execute([':uid' => $userId, ':uid2' => $userId, ':uid3' => $userId]);
        $rows = $stmt->fetchAll();

        foreach ($rows as &$r) {
            $pStmt = $pdo->prepare(
                'SELECT cm.user_id, up.username, up.display_name, cm.days_completed, cm.finished_at
                 FROM challenge_members cm
                 JOIN user_profiles up ON up.user_id = cm.user_id
                 WHERE cm.challenge_id = :cid
                 ORDER BY cm.days_completed DESC'
            );
            $pStmt->execute([':cid' => $r['id']]);
            $r['participants'] = $pStmt->fetchAll();
            $r['is_joined'] = (bool) $r['is_joined'];
        }
        jsonResponse(['ok' => true, 'challenges' => $rows]);
    }

    public static function createChallenge(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $title = trim((string) ($body['title'] ?? ''));
        $duration = (string) ($body['duration_days'] ?? '7');
        if (!in_array($duration, ['7', '14', '30'], true)) {
            jsonError('INVALID_DURATION', 'Challenge duration must be 7, 14, or 30 days.', 422);
        }
        if ($title === '' || mb_strlen($title) > 120) {
            jsonError('INVALID_TITLE', 'Challenge title must be 1-120 characters.', 422);
        }

        $id = generateUuidV4();
        $starts = date('Y-m-d');
        $ends = date('Y-m-d', strtotime('+' . ((int) $duration - 1) . ' days'));
        $pdo->prepare(
            'INSERT INTO challenges (id, creator_id, title, duration_days, starts_on, ends_on)
             VALUES (:id, :cid, :t, :dur, :s, :e)'
        )->execute([':id' => $id, ':cid' => $userId, ':t' => $title, ':dur' => $duration, ':s' => $starts, ':e' => $ends]);
        $pdo->prepare('INSERT INTO challenge_members (challenge_id, user_id) VALUES (:cid, :uid)')
            ->execute([':cid' => $id, ':uid' => $userId]);

        jsonResponse(['ok' => true, 'id' => $id], 201);
    }

    public static function joinChallenge(PDO $pdo, string $userId, string $challengeId): void
    {
        $pdo->prepare('INSERT IGNORE INTO challenge_members (challenge_id, user_id) VALUES (:cid, :uid)')
            ->execute([':cid' => $challengeId, ':uid' => $userId]);
        jsonResponse(['ok' => true]);
    }

    public static function leaveChallenge(PDO $pdo, string $userId, string $challengeId): void
    {
        $pdo->prepare('DELETE FROM challenge_members WHERE challenge_id = :cid AND user_id = :uid')
            ->execute([':cid' => $challengeId, ':uid' => $userId]);
        jsonResponse(['ok' => true]);
    }

    public static function logProgress(PDO $pdo, string $userId, string $challengeId): void
    {
        $cStmt = $pdo->prepare('SELECT duration_days FROM challenges WHERE id = :id LIMIT 1');
        $cStmt->execute([':id' => $challengeId]);
        $dur = (int) $cStmt->fetchColumn();
        if ($dur <= 0) {
            jsonError('NOT_FOUND', 'Challenge not found.', 404);
        }

        $pdo->prepare('INSERT IGNORE INTO challenge_progress (challenge_id, user_id, log_date) VALUES (:cid, :uid, CURDATE())')
            ->execute([':cid' => $challengeId, ':uid' => $userId]);

        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM challenge_progress WHERE challenge_id = :cid AND user_id = :uid');
        $cntStmt->execute([':cid' => $challengeId, ':uid' => $userId]);
        $daysDone = (int) $cntStmt->fetchColumn();

        $finished = $daysDone >= $dur;
        $pdo->prepare(
            'UPDATE challenge_members SET days_completed = :dc, finished_at = IF(:fin = 1 AND finished_at IS NULL, NOW(), finished_at)
             WHERE challenge_id = :cid AND user_id = :uid'
        )->execute([':dc' => $daysDone, ':fin' => $finished ? 1 : 0, ':cid' => $challengeId, ':uid' => $userId]);

        if ($finished) {
            $cfg = (require dirname(__DIR__) . '/Config/gamification.php')['points'];
            PointsService::award($pdo, $userId, 'challenge_finish', $cfg['challenge_finish'], "chal:{$userId}:{$challengeId}", 'challenge', $challengeId);
        }

        jsonResponse(['ok' => true, 'days_completed' => $daysDone, 'finished' => $finished]);
    }

    private static function computeGroupStreak(PDO $pdo, string $habitId, int $memberCount, int $quorumPct): int
    {
        if ($memberCount <= 0) return 0;
        $needed = max(1, (int) ceil(($memberCount * $quorumPct) / 100));
        $stmt = $pdo->prepare(
            'SELECT log_date, COUNT(DISTINCT user_id) AS cnt
             FROM shared_habit_logs
             WHERE shared_habit_id = :hid
             GROUP BY log_date
             HAVING cnt >= :needed
             ORDER BY log_date DESC
             LIMIT 60'
        );
        $stmt->execute([':hid' => $habitId, ':needed' => $needed]);
        $dates = array_column($stmt->fetchAll(), 'log_date');
        $streak = 0;
        $cursor = new DateTimeImmutable('today');
        foreach ($dates as $d) {
            if ($d === $cursor->format('Y-m-d')) {
                $streak++;
                $cursor = $cursor->modify('-1 day');
            } elseif ($streak === 0 && $d === $cursor->modify('-1 day')->format('Y-m-d')) {
                $streak++;
                $cursor = $cursor->modify('-2 days');
            } else {
                break;
            }
        }
        return $streak;
    }
}
