<?php
declare(strict_types=1);

/**
 * Polymorphic 1-Level Threaded Comments Controller (Shared Notes & Paintings)
 */
final class CommentController
{
    public static function index(PDO $pdo, string $userId, string $targetType, string $targetId): void
    {
        if ($targetType === 'note') {
            $perm = PolicyService::getSharePermission($pdo, $userId, 'note', $targetId);
            if (!PolicyService::canSharePermSatisfy($perm, 'view')) {
                jsonError('FORBIDDEN', 'You cannot view comments on this note.', 403);
            }
        } elseif ($targetType !== 'painting') {
            jsonError('INVALID_TARGET', 'Invalid comment target.', 422);
        }

        $stmt = $pdo->prepare(
            'SELECT c.*, up.username, up.display_name, up.avatar_path
             FROM comments c
             JOIN user_profiles up ON up.user_id = c.user_id
             WHERE c.target_type = :tt AND c.target_id = :tid AND c.deleted_at IS NULL
               AND NOT EXISTS (
                 SELECT 1 FROM user_blocks ub
                 WHERE (ub.blocker_id = :uid1 AND ub.blocked_id = c.user_id)
                    OR (ub.blocker_id = c.user_id AND ub.blocked_id = :uid2)
               )
             ORDER BY c.created_at ASC'
        );
        $stmt->execute([':tt' => $targetType, ':tid' => $targetId, ':uid1' => $userId, ':uid2' => $userId]);
        jsonResponse(['ok' => true, 'comments' => $stmt->fetchAll()]);
    }

    public static function store(PDO $pdo, string $userId, string $targetType, string $targetId): void
    {
        if ($targetType === 'note') {
            $perm = PolicyService::getSharePermission($pdo, $userId, 'note', $targetId);
            if (!PolicyService::canSharePermSatisfy($perm, 'comment')) {
                jsonError('FORBIDDEN', 'Comment permission required.', 403);
            }
        } elseif ($targetType !== 'painting') {
            jsonError('INVALID_TARGET', 'Invalid comment target.', 422);
        }

        $body = readJsonBody();
        $text = trim((string) ($body['body'] ?? ''));
        $parentId = isset($body['parent_id']) && $body['parent_id'] !== '' ? (string) $body['parent_id'] : null;

        if ($text === '' || mb_strlen($text) > 500) {
            jsonError('INVALID_COMMENT', 'Comment must be 1-500 characters.', 422);
        }
        if (UserProfile::containsDisallowedText($text)) {
            jsonError('DISALLOWED_TEXT', 'Comment contains disallowed language.', 422);
        }
        if (preg_match('#https?://|www\.#i', $text)) {
            jsonError('LINKS_NOT_ALLOWED', 'External links are not allowed in comments.', 422);
        }

        // Enforce 1-level threading
        if ($parentId !== null) {
            $pStmt = $pdo->prepare('SELECT parent_id FROM comments WHERE id = :pid AND target_type = :tt AND target_id = :tid AND deleted_at IS NULL LIMIT 1');
            $pStmt->execute([':pid' => $parentId, ':tt' => $targetType, ':tid' => $targetId]);
            $pRow = $pStmt->fetch();
            if (!$pRow) {
                jsonError('INVALID_PARENT', 'Parent comment not found.', 404);
            }
            if (!empty($pRow['parent_id'])) {
                $parentId = (string) $pRow['parent_id']; // Flatten replies to 1 level
            }
        }

        $id = generateUuidV4();
        $stmt = $pdo->prepare(
            'INSERT INTO comments (id, target_type, target_id, user_id, parent_id, body)
             VALUES (:id, :tt, :tid, :uid, :pid, :body)'
        );
        $stmt->execute([
            ':id' => $id,
            ':tt' => $targetType,
            ':tid' => $targetId,
            ':uid' => $userId,
            ':pid' => $parentId,
            ':body' => $text,
        ]);

        if ($targetType === 'painting') {
            $pdo->prepare('UPDATE paintings SET comment_count = comment_count + 1 WHERE id = :id')->execute([':id' => $targetId]);
        }

        jsonResponse(['ok' => true, 'id' => $id], 201);
    }

    public static function update(PDO $pdo, string $userId, string $commentId): void
    {
        $body = readJsonBody();
        $text = trim((string) ($body['body'] ?? ''));
        if ($text === '' || mb_strlen($text) > 500) {
            jsonError('INVALID_COMMENT', 'Comment must be 1-500 characters.', 422);
        }
        if (UserProfile::containsDisallowedText($text)) {
            jsonError('DISALLOWED_TEXT', 'Comment contains disallowed language.', 422);
        }

        $stmt = $pdo->prepare(
            'UPDATE comments SET body = :b, edited_at = NOW()
             WHERE id = :id AND user_id = :uid AND deleted_at IS NULL
               AND created_at >= DATE_SUB(NOW(), INTERVAL 10 MINUTE)'
        );
        $stmt->execute([':b' => $text, ':id' => $commentId, ':uid' => $userId]);
        if ($stmt->rowCount() === 0) {
            jsonError('EDIT_WINDOW_EXPIRED', 'Comments can only be edited by their author within 10 minutes.', 403);
        }
        jsonResponse(['ok' => true]);
    }

    public static function destroy(PDO $pdo, string $userId, string $commentId): void
    {
        $stmt = $pdo->prepare('SELECT * FROM comments WHERE id = :id AND deleted_at IS NULL LIMIT 1');
        $stmt->execute([':id' => $commentId]);
        $c = $stmt->fetch();
        if (!$c) {
            jsonError('NOT_FOUND', 'Comment not found.', 404);
        }

        $canDelete = $c['user_id'] === $userId;
        if (!$canDelete && $c['target_type'] === 'note') {
            $perm = PolicyService::getSharePermission($pdo, $userId, 'note', $c['target_id']);
            $canDelete = $perm === 'owner';
        } elseif (!$canDelete && $c['target_type'] === 'painting') {
            $pStmt = $pdo->prepare('SELECT user_id FROM paintings WHERE id = :id LIMIT 1');
            $pStmt->execute([':id' => $c['target_id']]);
            $canDelete = $pStmt->fetchColumn() === $userId;
        }
        if (!$canDelete) {
            jsonError('FORBIDDEN', 'You cannot delete this comment.', 403);
        }

        $pdo->prepare('UPDATE comments SET deleted_at = NOW() WHERE id = :id')->execute([':id' => $commentId]);
        jsonResponse(['ok' => true]);
    }
}
