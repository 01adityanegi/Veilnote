<?php
declare(strict_types=1);

/**
 * Points Ledger, Levels, Badges & Friends Leaderboards Controller
 */
final class PointsController
{
    public static function summary(PDO $pdo, string $userId): void
    {
        $prof = UserProfile::findByUserId($pdo, $userId);
        $total = (int) ($prof['total_points'] ?? 0);
        $lvlInfo = PointsService::levelForPoints($total);

        jsonResponse([
            'ok' => true,
            'total_points' => $total,
            'level' => $lvlInfo['current'],
            'next_level' => $lvlInfo['next'],
            'best_streak' => (int) ($prof['best_streak'] ?? 0),
        ]);
    }

    public static function ledger(PDO $pdo, string $userId): void
    {
        $stmt = $pdo->prepare(
            'SELECT id, action, points, reference_type, reference_id, created_at
             FROM points_ledger
             WHERE user_id = :uid
             ORDER BY created_at DESC
             LIMIT 100'
        );
        $stmt->execute([':uid' => $userId]);
        jsonResponse(['ok' => true, 'entries' => $stmt->fetchAll()]);
    }

    public static function badges(PDO $pdo, string $userId): void
    {
        $cfg = require dirname(__DIR__) . '/Config/gamification.php';
        $stmt = $pdo->prepare('SELECT badge_slug, progress, unlocked_at FROM user_badges WHERE user_id = :uid');
        $stmt->execute([':uid' => $userId]);
        $owned = [];
        foreach ($stmt->fetchAll() as $row) {
            $owned[$row['badge_slug']] = $row;
        }

        $badges = [];
        foreach ($cfg['badges'] as $b) {
            $u = $owned[$b['slug']] ?? null;
            $badges[] = array_merge($b, [
                'progress' => (int) ($u['progress'] ?? 0),
                'unlocked_at' => $u['unlocked_at'] ?? null,
            ]);
        }
        jsonResponse(['ok' => true, 'badges' => $badges]);
    }

    public static function leaderboard(PDO $pdo, string $userId): void
    {
        $scope = (string) ($_GET['scope'] ?? 'weekly');
        $weekStart = date('Y-m-d', strtotime('monday this week'));

        $sql = "SELECT up.user_id, up.username, up.display_name, up.avatar_path, up.level,
                       up.total_points, up.best_streak,
                       COALESCE(ws.points, 0) AS weekly_points,
                       COALESCE(ws.consistency_pct, 0) AS consistency_pct
                FROM user_profiles up
                LEFT JOIN privacy_settings ps ON ps.user_id = up.user_id
                LEFT JOIN weekly_stats ws ON ws.user_id = up.user_id AND ws.week_start = :ws
                WHERE (ps.hide_from_leaderboards IS NULL OR ps.hide_from_leaderboards = 0)
                  AND (
                    up.user_id = :uid1
                    OR EXISTS (
                      SELECT 1 FROM friendships f
                      WHERE f.user_id = :uid2 AND f.friend_id = up.user_id AND f.status = 'accepted'
                    )
                  )
                  AND NOT EXISTS (
                    SELECT 1 FROM user_blocks ub
                    WHERE (ub.blocker_id = :uid_b1 AND ub.blocked_id = up.user_id)
                       OR (ub.blocker_id = up.user_id AND ub.blocked_id = :uid_b2)
                  )";
        $sql .= $scope === 'all_time'
            ? ' ORDER BY up.total_points DESC, up.best_streak DESC LIMIT 50'
            : ' ORDER BY weekly_points DESC, up.best_streak DESC LIMIT 50';

        $stmt = $pdo->prepare($sql);
        $stmt->execute([
            ':ws' => $weekStart,
            ':uid1' => $userId,
            ':uid2' => $userId,
            ':uid_b1' => $userId,
            ':uid_b2' => $userId,
        ]);

        jsonResponse([
            'ok' => true,
            'scope' => $scope === 'all_time' ? 'all_time' : 'weekly',
            'week_start' => $weekStart,
            'rows' => $stmt->fetchAll(),
        ]);
    }
}
