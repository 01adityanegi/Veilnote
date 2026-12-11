<?php
declare(strict_types=1);

/**
 * User Reporting Controller (Reporter identity stays private; content hidden immediately for reporter)
 */
final class ReportController
{
    public static function store(PDO $pdo, string $userId): void
    {
        RateLimitMiddleware::checkSocialLimit($pdo, $userId, 'report', 10);

        $body = readJsonBody();
        $targetType = (string) ($body['target_type'] ?? '');
        $targetId = trim((string) ($body['target_id'] ?? ''));
        $reason = (string) ($body['reason'] ?? 'other');
        $details = mb_substr(trim((string) ($body['details'] ?? '')), 0, 500);

        if (!in_array($targetType, ['painting', 'comment', 'profile', 'shared_note', 'feed_item'], true)) {
            jsonError('INVALID_TARGET', 'Invalid report target type.', 422);
        }
        if ($targetId === '') {
            jsonError('MISSING_TARGET', 'Target ID is required.', 422);
        }
        if (!in_array($reason, ['spam', 'harassment', 'nsfw', 'hate', 'impersonation', 'other'], true)) {
            $reason = 'other';
        }

        $id = generateUuidV4();
        $stmt = $pdo->prepare(
            'INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, status)
             VALUES (:id, :rid, :tt, :tid, :rsn, :det, "open")'
        );
        $stmt->execute([
            ':id' => $id,
            ':rid' => $userId,
            ':tt' => $targetType,
            ':tid' => $targetId,
            ':rsn' => $reason,
            ':det' => $details,
        ]);

        // Hide feed item immediately for reporter if applicable
        if ($targetType === 'feed_item') {
            $pdo->prepare('INSERT IGNORE INTO feed_hidden_items (user_id, feed_item_id) VALUES (:uid, :fid)')
                ->execute([':uid' => $userId, ':fid' => $targetId]);
        }

        jsonResponse(['ok' => true, 'report_id' => $id, 'hidden_for_reporter' => true], 201);
    }
}
