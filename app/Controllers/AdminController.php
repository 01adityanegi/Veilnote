<?php
declare(strict_types=1);

/**
 * Protected Admin & Moderation API Controller (/admin/api/*)
 */
final class AdminController
{
    public static function queue(PDO $pdo, string $adminId): void
    {
        AdminMiddleware::requireAdmin($pdo, $adminId);
        $stmt = $pdo->prepare(
            "SELECT r.id, r.target_type, r.target_id, r.reason, r.details, r.status, r.created_at
             FROM reports r
             WHERE r.status IN ('open', 'reviewing')
             ORDER BY r.created_at ASC
             LIMIT 50"
        );
        $stmt->execute();
        jsonResponse(['ok' => true, 'queue' => $stmt->fetchAll()]);
    }

    public static function action(PDO $pdo, string $adminId): void
    {
        AdminMiddleware::requireAdmin($pdo, $adminId);
        $body = readJsonBody();
        $actionType = (string) ($body['action_type'] ?? '');
        $targetUserId = trim((string) ($body['target_user_id'] ?? ''));
        $reportId = trim((string) ($body['report_id'] ?? ''));
        $reason = mb_substr(trim((string) ($body['reason'] ?? 'Moderation action')), 0, 500);

        if (!in_array($actionType, ['warn', 'shadow_limit', 'suspend', 'takedown', 'restore', 'dismiss_report'], true)) {
            jsonError('INVALID_ACTION', 'Invalid moderation action.', 422);
        }

        if ($targetUserId !== '') {
            $pdo->prepare(
                'INSERT INTO moderation_actions (id, admin_id, target_user_id, action_type, reason)
                 VALUES (:id, :aid, :tuid, :act, :rsn)'
            )->execute([
                ':id' => generateUuidV4(),
                ':aid' => $adminId,
                ':tuid' => $targetUserId,
                ':act' => $actionType,
                ':rsn' => $reason,
            ]);
        }

        if ($reportId !== '') {
            $nextStatus = $actionType === 'dismiss_report' ? 'dismissed' : 'resolved';
            $pdo->prepare('UPDATE reports SET status = :st WHERE id = :id')
                ->execute([':st' => $nextStatus, ':id' => $reportId]);
        }

        if ($actionType === 'takedown' && !empty($body['painting_id'])) {
            $pdo->prepare("UPDATE paintings SET status = 'removed' WHERE id = :pid")
                ->execute([':pid' => (string) $body['painting_id']]);
        }

        $pdo->prepare(
            'INSERT INTO audit_log (actor_id, action, target_type, target_id, meta, ip_address)
             VALUES (:aid, :act, :tt, :tid, :meta, :ip)'
        )->execute([
            ':aid' => $adminId,
            ':act' => $actionType,
            ':tt' => $reportId !== '' ? 'report' : 'user',
            ':tid' => $reportId !== '' ? $reportId : $targetUserId,
            ':meta' => json_encode(['reason' => $reason]),
            ':ip' => substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45),
        ]);

        jsonResponse(['ok' => true]);
    }

    public static function audit(PDO $pdo, string $adminId): void
    {
        AdminMiddleware::requireAdmin($pdo, $adminId);
        $stmt = $pdo->query('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 100');
        jsonResponse(['ok' => true, 'entries' => $stmt->fetchAll()]);
    }

    public static function metrics(PDO $pdo, string $adminId): void
    {
        AdminMiddleware::requireAdmin($pdo, $adminId);
        $openReports = (int) $pdo->query("SELECT COUNT(*) FROM reports WHERE status = 'open'")->fetchColumn();
        $flaggedLedger = (int) $pdo->query('SELECT COUNT(*) FROM points_ledger WHERE flagged_review = 1')->fetchColumn();
        $livePaintings = (int) $pdo->query("SELECT COUNT(*) FROM paintings WHERE status = 'live' AND deleted_at IS NULL")->fetchColumn();
        jsonResponse([
            'ok' => true,
            'open_reports' => $openReports,
            'flagged_points_events' => $flaggedLedger,
            'live_paintings' => $livePaintings,
        ]);
    }
}
