<?php
declare(strict_types=1);

final class SocialController
{
    public static function overview(PDO $pdo, string $userId): void
    {
        $ptStmt = $pdo->prepare('SELECT points, level, best_streak FROM user_points WHERE user_id = :uid LIMIT 1');
        $ptStmt->execute([':uid' => $userId]);
        $pt = $ptStmt->fetch() ?: ['points' => 0, 'level' => 1, 'best_streak' => 0];

        $frStmt = $pdo->prepare(
            "SELECT u.id, u.email, COALESCE(up.points, 0) AS points, COALESCE(up.level, 1) AS level, COALESCE(up.best_streak, 0) AS best_streak
             FROM friendships f
             JOIN users u ON u.id = f.friend_id
             LEFT JOIN user_points up ON up.user_id = u.id
             WHERE f.user_id = :uid AND f.status = 'accepted'
             ORDER BY up.points DESC, u.email ASC"
        );
        $frStmt->execute([':uid' => $userId]);
        $friends = $frStmt->fetchAll();

        $shStmt = $pdo->prepare(
            'SELECT n.id, n.title, n.body, n.tags, n.color, n.updated_at, u.email AS owner_email
             FROM shared_notes sn
             JOIN notes n ON n.id = sn.note_id
             JOIN users u ON u.id = sn.owner_id
             WHERE sn.shared_with_id = :uid AND n.vault_id IS NULL AND n.deleted_at IS NULL
             ORDER BY sn.created_at DESC'
        );
        $shStmt->execute([':uid' => $userId]);
        $shared = $shStmt->fetchAll();
        foreach ($shared as &$s) {
            $s['tags'] = $s['tags'] ? json_decode((string) $s['tags'], true) : [];
        }

        jsonResponse([
            'ok' => true,
            'points' => (int) $pt['points'],
            'level' => (int) $pt['level'],
            'best_streak' => (int) $pt['best_streak'],
            'friends' => $friends,
            'shared_notes' => $shared,
        ]);
    }

    public static function awardPoints(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $delta = max(0, min(500, (int) ($body['delta'] ?? 0)));
        $streak = max(0, (int) ($body['best_streak'] ?? 0));

        $stmt = $pdo->prepare(
            'INSERT INTO user_points (user_id, points, level, best_streak)
             VALUES (:uid, :pts, FLOOR(:pts2 / 100) + 1, :streak)
             ON DUPLICATE KEY UPDATE
                points = points + :pts3,
                level = FLOOR((points + :pts4) / 100) + 1,
                best_streak = GREATEST(best_streak, :streak2)'
        );
        $stmt->execute([
            ':uid' => $userId,
            ':pts' => $delta,
            ':pts2' => $delta,
            ':pts3' => $delta,
            ':pts4' => $delta,
            ':streak' => $streak,
            ':streak2' => $streak,
        ]);

        self::overview($pdo, $userId);
    }

    public static function addFriend(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $email = mb_strtolower(trim((string) ($body['email'] ?? '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            jsonError('INVALID_EMAIL', 'Enter a valid friend email.', 422);
        }

        $friend = User::findByEmail($pdo, $email);
        if (!$friend) {
            jsonError('NOT_FOUND', 'No Veilnote user found with that email.', 404);
        }
        if ($friend['id'] === $userId) {
            jsonError('INVALID_FRIEND', 'You cannot add yourself.', 422);
        }

        $stmt = $pdo->prepare(
            "INSERT IGNORE INTO friendships (id, user_id, friend_id, status) VALUES (:id, :uid, :fid, 'accepted')"
        );
        $stmt->execute([':id' => generateUuidV4(), ':uid' => $userId, ':fid' => $friend['id']]);
        $stmt->execute([':id' => generateUuidV4(), ':uid' => $friend['id'], ':fid' => $userId]);

        self::overview($pdo, $userId);
    }

    public static function shareNote(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $noteId = (string) ($body['note_id'] ?? '');
        $email = mb_strtolower(trim((string) ($body['email'] ?? '')));

        $note = Note::findForUser($pdo, $userId, $noteId);
        if (!$note) {
            jsonError('NOT_FOUND', 'Note not found.', 404);
        }
        if (!empty($note['vault_id'])) {
            jsonError('FORBIDDEN', 'Safe Folder notes cannot be shared.', 403);
        }

        $target = User::findByEmail($pdo, $email);
        if (!$target) {
            jsonError('NOT_FOUND', 'Friend email not found.', 404);
        }

        $stmt = $pdo->prepare(
            'INSERT IGNORE INTO shared_notes (id, note_id, owner_id, shared_with_id) VALUES (:id, :nid, :oid, :tid)'
        );
        $stmt->execute([
            ':id' => generateUuidV4(),
            ':nid' => $noteId,
            ':oid' => $userId,
            ':tid' => $target['id'],
        ]);

        jsonResponse(['ok' => true]);
    }
}
