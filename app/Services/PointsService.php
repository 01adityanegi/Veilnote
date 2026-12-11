<?php
declare(strict_types=1);

/**
 * Server-Authoritative Points Engine, Anti-Cheat & Level/Badge Evaluator
 */
final class PointsService
{
    public static function levelForPoints(int $points): array
    {
        $cfg = require dirname(__DIR__) . '/Config/gamification.php';
        $levels = $cfg['levels'];
        $current = $levels[0];
        $next = $levels[1] ?? null;
        for ($i = 0; $i < count($levels); $i++) {
            if ($points >= $levels[$i]['min_points']) {
                $current = $levels[$i];
                $next = $levels[$i + 1] ?? null;
            }
        }
        return ['current' => $current, 'next' => $next];
    }

    public static function award(
        PDO $pdo,
        string $userId,
        string $action,
        int $points,
        string $idempotencyKey,
        ?string $refType = null,
        ?string $refId = null,
        ?string $clientTs = null
    ): int {
        if ($points <= 0) {
            return 0;
        }

        // Clock skew detection
        $skewSec = 0;
        $flagged = 0;
        $clientDt = null;
        if ($clientTs !== null && $clientTs !== '') {
            $ts = strtotime($clientTs);
            if ($ts !== false) {
                $clientDt = date('Y-m-d H:i:s', $ts);
                $skewSec = $ts - time();
                if (abs($skewSec) > 300) {
                    $flagged = 1;
                }
                // Backdated logs older than 24 hours earn no points
                if ((time() - $ts) > 86400) {
                    return 0;
                }
            }
        }

        $stmt = $pdo->prepare(
            'INSERT IGNORE INTO points_ledger
             (id, user_id, action, points, reference_type, reference_id, idempotency_key, client_ts, clock_skew_sec, flagged_review)
             VALUES (:id, :uid, :act, :pts, :rt, :rid, :ikey, :cts, :skew, :flag)'
        );
        $stmt->execute([
            ':id' => generateUuidV4(),
            ':uid' => $userId,
            ':act' => $action,
            ':pts' => $points,
            ':rt' => $refType,
            ':rid' => $refId,
            ':ikey' => $idempotencyKey,
            ':cts' => $clientDt,
            ':skew' => $skewSec,
            ':flag' => $flagged,
        ]);

        if ($stmt->rowCount() === 0) {
            return 0; // Idempotent duplicate
        }

        // Update materialized profile totals & weekly_stats
        $pdo->prepare('UPDATE user_profiles SET total_points = total_points + :pts WHERE user_id = :uid')
            ->execute([':pts' => $points, ':uid' => $userId]);

        $totStmt = $pdo->prepare('SELECT total_points FROM user_profiles WHERE user_id = :uid LIMIT 1');
        $totStmt->execute([':uid' => $userId]);
        $total = (int) $totStmt->fetchColumn();
        $lvlInfo = self::levelForPoints($total);

        $pdo->prepare('UPDATE user_profiles SET level = :lvl WHERE user_id = :uid')
            ->execute([':lvl' => (int) $lvlInfo['current']['level'], ':uid' => $userId]);

        $weekStart = date('Y-m-d', strtotime('monday this week'));
        $pdo->prepare(
            'INSERT INTO weekly_stats (user_id, week_start, points) VALUES (:uid, :ws, :pts)
             ON DUPLICATE KEY UPDATE points = points + :pts2'
        )->execute([':uid' => $userId, ':ws' => $weekStart, ':pts' => $points, ':pts2' => $points]);

        return $points;
    }

    public static function countActionToday(PDO $pdo, string $userId, string $action): int
    {
        $stmt = $pdo->prepare(
            'SELECT COUNT(*) FROM points_ledger WHERE user_id = :uid AND action = :act AND DATE(created_at) = CURDATE()'
        );
        $stmt->execute([':uid' => $userId, ':act' => $action]);
        return (int) $stmt->fetchColumn();
    }

    public static function countActionThisWeek(PDO $pdo, string $userId, string $action): int
    {
        $weekStart = date('Y-m-d', strtotime('monday this week'));
        $stmt = $pdo->prepare(
            'SELECT COUNT(*) FROM points_ledger WHERE user_id = :uid AND action = :act AND created_at >= :ws'
        );
        $stmt->execute([':uid' => $userId, ':act' => $action, ':ws' => $weekStart]);
        return (int) $stmt->fetchColumn();
    }

    public static function awardForTaskCompletion(PDO $pdo, string $userId, array $task, ?string $clientTs = null): int
    {
        $cfg = (require dirname(__DIR__) . '/Config/gamification.php')['points'];
        if (self::countActionToday($pdo, $userId, 'task_complete') >= $cfg['task_daily_cap']) {
            return 0;
        }
        // Tasks created and completed within 60 seconds do not count
        $created = strtotime((string) ($task['created_at'] ?? 'now'));
        if ((time() - $created) < $cfg['task_min_age_seconds']) {
            return 0;
        }
        return self::award(
            $pdo,
            $userId,
            'task_complete',
            $cfg['task_complete'],
            "task:{$userId}:{$task['id']}",
            'task',
            $task['id'],
            $clientTs
        );
    }

    public static function awardForHabitLog(PDO $pdo, string $userId, array $habit, string $status, int $streakDay, ?string $clientTs = null): int
    {
        // Streak freezes and skipped days never grant streak or completion bonus points
        if ($status !== 'done' || !empty($habit['vault_id'])) {
            return 0;
        }
        $cfg = (require dirname(__DIR__) . '/Config/gamification.php')['points'];
        $awarded = 0;
        if (self::countActionToday($pdo, $userId, 'habit_complete') < $cfg['habit_daily_cap']) {
            $today = date('Y-m-d');
            $awarded += self::award(
                $pdo,
                $userId,
                'habit_complete',
                $cfg['habit_complete'],
                "habit:{$userId}:{$habit['id']}:{$today}",
                'habit',
                $habit['id'],
                $clientTs
            );
        }
        if ($streakDay > 0) {
            $today = date('Y-m-d');
            $streakBonus = min($cfg['daily_streak_cap'], $cfg['daily_streak_per_day'] * $streakDay);
            $awarded += self::award(
                $pdo,
                $userId,
                'daily_streak_bonus',
                $streakBonus,
                "streak_day:{$userId}:{$today}",
                'habit',
                $habit['id'],
                $clientTs
            );
            if (isset($cfg['streak_milestones'][$streakDay])) {
                $awarded += self::award(
                    $pdo,
                    $userId,
                    "streak_milestone_{$streakDay}",
                    $cfg['streak_milestones'][$streakDay],
                    "milestone:{$userId}:{$habit['id']}:{$streakDay}",
                    'habit',
                    $habit['id'],
                    $clientTs
                );
            }
        }
        return $awarded;
    }

    public static function awardForFriendship(PDO $pdo, string $userA, string $userB): void
    {
        $cfg = (require dirname(__DIR__) . '/Config/gamification.php')['points'];
        foreach ([[$userA, $userB], [$userB, $userA]] as [$u, $other]) {
            if (self::countActionThisWeek($pdo, $u, 'friend_added') >= $cfg['friend_weekly_cap']) {
                continue;
            }
            $otherProf = UserProfile::findByUserId($pdo, $other);
            if (!$otherProf || empty($otherProf['email_verified_at'])) {
                continue;
            }
            $ageHours = (time() - strtotime((string) $otherProf['joined_at'])) / 3600;
            if ($ageHours < $cfg['friend_min_account_age_hours']) {
                continue;
            }
            $pair = [$userA, $userB];
            sort($pair);
            self::award($pdo, $u, 'friend_added', $cfg['friend_added'], "friend:{$u}:{$pair[0]}:{$pair[1]}", 'user', $other);
        }
    }
}
