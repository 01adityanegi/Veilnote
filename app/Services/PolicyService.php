<?php
declare(strict_types=1);

/**
 * Central Authorization Policy Service ("Can user X perform action A on item Y?").
 * Enforces block symmetry, privacy modes, minor restrictions, and hard vault isolation.
 */
final class PolicyService
{
    public static function isBlocked(PDO $pdo, string $userA, string $userB): bool
    {
        if ($userA === '' || $userB === '' || $userA === $userB) {
            return false;
        }
        // Check user_blocks if table exists (Phase 2+), otherwise false
        try {
            $stmt = $pdo->prepare(
                'SELECT 1 FROM user_blocks
                 WHERE (blocker_id = :a1 AND blocked_id = :b1)
                    OR (blocker_id = :b2 AND blocked_id = :a2)
                 LIMIT 1'
            );
            $stmt->execute([':a1' => $userA, ':b1' => $userB, ':b2' => $userB, ':a2' => $userA]);
            return (bool) $stmt->fetchColumn();
        } catch (PDOException) {
            return false;
        }
    }

    public static function isFriend(PDO $pdo, string $userA, string $userB): bool
    {
        if ($userA === '' || $userB === '' || $userA === $userB) {
            return false;
        }
        try {
            $stmt = $pdo->prepare(
                "SELECT 1 FROM friendships
                 WHERE ((user_id = :a1 AND friend_id = :b1) OR (user_id = :b2 AND friend_id = :a2))
                   AND status = 'accepted'
                 LIMIT 1"
            );
            $stmt->execute([':a1' => $userA, ':b1' => $userB, ':b2' => $userB, ':a2' => $userA]);
            return (bool) $stmt->fetchColumn();
        } catch (PDOException) {
            return false;
        }
    }

    public static function isCloseFriend(PDO $pdo, string $ownerId, string $viewerId): bool
    {
        if ($ownerId === $viewerId) {
            return true;
        }
        try {
            $stmt = $pdo->prepare(
                'SELECT 1 FROM friend_group_members fgm
                 JOIN friend_groups fg ON fg.id = fgm.group_id
                 WHERE fg.owner_id = :oid AND fgm.friend_id = :vid
                 LIMIT 1'
            );
            $stmt->execute([':oid' => $ownerId, ':vid' => $viewerId]);
            return (bool) $stmt->fetchColumn();
        } catch (PDOException) {
            return false;
        }
    }

    public static function canViewProfile(PDO $pdo, ?string $viewerId, array $targetProfile): bool
    {
        $targetId = (string) ($targetProfile['user_id'] ?? '');
        if ($targetId === '') {
            return false;
        }
        if ($viewerId !== null && $viewerId === $targetId) {
            return true;
        }
        if ($viewerId !== null && self::isBlocked($pdo, $viewerId, $targetId)) {
            return false;
        }

        $mode = (string) ($targetProfile['privacy_mode'] ?? 'friends');
        if ($mode === 'public' && empty($targetProfile['is_minor_restricted'])) {
            return true;
        }
        if ($viewerId === null) {
            return false;
        }
        // Both 'private' and 'friends' require accepted friendship for non-owners;
        // 'private' additionally hides consistency/gallery details in profile payload.
        return self::isFriend($pdo, $viewerId, $targetId);
    }

    public static function canViewVaultItem(): bool
    {
        // Hard rule: vault items can NEVER be shared, liked, published, or seen by anyone else.
        return false;
    }

    public static function canAccessNote(PDO $pdo, string $userId, array $note): bool
    {
        if (!empty($note['vault_id'])) {
            return $note['user_id'] === $userId;
        }
        return $note['user_id'] === $userId;
    }

    public static function isVaultItem(PDO $pdo, string $itemType, string $itemId): bool
    {
        if ($itemType === 'note' || $itemType === 'task_list') {
            $stmt = $pdo->prepare('SELECT vault_id FROM notes WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $itemId]);
            $row = $stmt->fetch();
            if ($row && !empty($row['vault_id'])) {
                return true;
            }
            if ($itemType === 'task_list') {
                // Also check if itemId is a task linked to a vault note
                $tStmt = $pdo->prepare(
                    'SELECT n.vault_id FROM tasks t JOIN notes n ON n.id = t.note_id WHERE t.id = :id LIMIT 1'
                );
                $tStmt->execute([':id' => $itemId]);
                $tRow = $tStmt->fetch();
                if ($tRow && !empty($tRow['vault_id'])) {
                    return true;
                }
            }
            return false;
        }
        if ($itemType === 'board') {
            $stmt = $pdo->prepare('SELECT vault_id FROM boards WHERE id = :id LIMIT 1');
            $stmt->execute([':id' => $itemId]);
            $row = $stmt->fetch();
            return (bool) ($row && !empty($row['vault_id']));
        }
        return true;
    }

    public static function getSharePermission(PDO $pdo, string $userId, string $itemType, string $itemId): ?string
    {
        if (self::isVaultItem($pdo, $itemType, $itemId)) {
            return null;
        }
        // Check ownership first
        $table = $itemType === 'board' ? 'boards' : 'notes';
        $own = $pdo->prepare("SELECT user_id, vault_id FROM {$table} WHERE id = :id AND deleted_at IS NULL LIMIT 1");
        $own->execute([':id' => $itemId]);
        $item = $own->fetch();
        if (!$item || !empty($item['vault_id'])) {
            return null;
        }
        if ($item['user_id'] === $userId) {
            return 'owner';
        }
        if (self::isBlocked($pdo, $userId, $item['user_id'])) {
            return null;
        }

        $stmt = $pdo->prepare(
            'SELECT permission FROM share_grants
             WHERE item_type = :t AND item_id = :iid AND grantee_id = :uid
               AND revoked_at IS NULL
               AND (expires_at IS NULL OR expires_at > NOW())
             ORDER BY FIELD(permission, "edit", "comment", "view") ASC
             LIMIT 1'
        );
        $stmt->execute([':t' => $itemType, ':iid' => $itemId, ':uid' => $userId]);
        $perm = $stmt->fetchColumn();
        return $perm ? (string) $perm : null;
    }

    public static function canSharePermSatisfy(?string $actual, string $required): bool
    {
        if ($actual === null) return false;
        $rank = ['view' => 1, 'comment' => 2, 'edit' => 3, 'owner' => 4];
        return ($rank[$actual] ?? 0) >= ($rank[$required] ?? 99);
    }

    public static function canAccessConsistencyField(PDO $pdo, string $ownerId, ?string $viewerId, string $visibility): bool
    {
        if ($viewerId === $ownerId) {
            return true;
        }
        if ($viewerId === null || self::isBlocked($pdo, $ownerId, $viewerId)) {
            return false;
        }
        if ($visibility === 'nobody') {
            return false;
        }
        if ($visibility === 'close_friends') {
            return self::isFriend($pdo, $ownerId, $viewerId) && self::isCloseFriend($pdo, $ownerId, $viewerId);
        }
        if ($visibility === 'friends') {
            return self::isFriend($pdo, $ownerId, $viewerId);
        }
        return false;
    }
}
