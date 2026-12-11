<?php
declare(strict_types=1);

/**
 * ShareGrant Model: Per-item Sharing, Presence, Activity Log & Per-Block LWW Merge
 */
final class ShareGrant
{
    public static function assertShareable(PDO $pdo, string $ownerId, string $itemType, string $itemId): array
    {
        if (!in_array($itemType, ['note', 'task_list', 'board'], true)) {
            jsonError('INVALID_ITEM_TYPE', 'Invalid share item type.', 422);
        }
        if (PolicyService::isVaultItem($pdo, $itemType, $itemId)) {
            jsonError('VAULT_FORBIDDEN', 'Safe Folder (vault) items can never be shared.', 403);
        }

        $table = $itemType === 'board' ? 'boards' : 'notes';
        $stmt = $pdo->prepare("SELECT * FROM {$table} WHERE id = :id AND user_id = :uid AND deleted_at IS NULL LIMIT 1");
        $stmt->execute([':id' => $itemId, ':uid' => $ownerId]);
        $item = $stmt->fetch();
        if (!$item) {
            jsonError('NOT_FOUND', 'Item not found.', 404);
        }
        if (!empty($item['vault_id'])) {
            jsonError('VAULT_FORBIDDEN', 'Safe Folder (vault) items can never be shared.', 403);
        }
        return $item;
    }

    public static function listSharedWithMe(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare(
            "SELECT sg.id AS grant_id, sg.item_type, sg.item_id, sg.permission, sg.is_e2ee, sg.e2ee_ciphertext,
                    sg.expires_at, sg.created_at AS shared_at,
                    up.username AS owner_username, up.display_name AS owner_display_name, up.avatar_path AS owner_avatar,
                    COALESCE(n.title, b.title, 'Untitled') AS title,
                    COALESCE(n.updated_at, b.updated_at, sg.updated_at) AS item_updated_at
             FROM share_grants sg
             JOIN user_profiles up ON up.user_id = sg.owner_id
             LEFT JOIN notes n ON (sg.item_type IN ('note', 'task_list') AND n.id = sg.item_id AND n.vault_id IS NULL AND n.deleted_at IS NULL)
             LEFT JOIN boards b ON (sg.item_type = 'board' AND b.id = sg.item_id AND b.vault_id IS NULL AND b.deleted_at IS NULL)
             WHERE sg.grantee_id = :uid
               AND sg.revoked_at IS NULL
               AND (sg.expires_at IS NULL OR sg.expires_at > NOW())
               AND NOT EXISTS (
                 SELECT 1 FROM user_blocks ub
                 WHERE (ub.blocker_id = :uid_b1 AND ub.blocked_id = sg.owner_id)
                    OR (ub.blocker_id = sg.owner_id AND ub.blocked_id = :uid_b2)
               )
             ORDER BY item_updated_at DESC"
        );
        $stmt->execute([':uid' => $userId, ':uid_b1' => $userId, ':uid_b2' => $userId]);
        return $stmt->fetchAll();
    }

    public static function listSharedByMe(PDO $pdo, string $ownerId): array
    {
        $stmt = $pdo->prepare(
            "SELECT sg.id AS grant_id, sg.item_type, sg.item_id, sg.grantee_id, sg.permission, sg.is_e2ee,
                    sg.share_token_hash IS NOT NULL AS is_link_share, sg.expires_at, sg.created_at,
                    up.username AS grantee_username, up.display_name AS grantee_display_name,
                    COALESCE(n.title, b.title, 'Untitled') AS title
             FROM share_grants sg
             LEFT JOIN user_profiles up ON up.user_id = sg.grantee_id
             LEFT JOIN notes n ON (sg.item_type IN ('note', 'task_list') AND n.id = sg.item_id AND n.vault_id IS NULL)
             LEFT JOIN boards b ON (sg.item_type = 'board' AND b.id = sg.item_id AND b.vault_id IS NULL)
             WHERE sg.owner_id = :uid AND sg.revoked_at IS NULL
             ORDER BY sg.created_at DESC"
        );
        $stmt->execute([':uid' => $ownerId]);
        return $stmt->fetchAll();
    }

    public static function recordActivity(PDO $pdo, string $itemType, string $itemId, string $actorId, string $action, array $details = []): void
    {
        $stmt = $pdo->prepare(
            'INSERT INTO share_activity_log (id, item_type, item_id, actor_id, action, details)
             VALUES (:id, :t, :iid, :aid, :act, :det)'
        );
        $stmt->execute([
            ':id' => generateUuidV4(),
            ':t' => $itemType,
            ':iid' => $itemId,
            ':aid' => $actorId,
            ':act' => $action,
            ':det' => json_encode($details, JSON_UNESCAPED_UNICODE),
        ]);
    }

    public static function touchPresence(PDO $pdo, string $itemType, string $itemId, string $userId): array
    {
        $stmt = $pdo->prepare(
            'INSERT INTO share_presence (item_type, item_id, user_id, last_seen_at)
             VALUES (:t, :iid, :uid, NOW())
             ON DUPLICATE KEY UPDATE last_seen_at = NOW()'
        );
        $stmt->execute([':t' => $itemType, ':iid' => $itemId, ':uid' => $userId]);

        $list = $pdo->prepare(
            'SELECT sp.user_id, up.username, up.display_name, sp.last_seen_at
             FROM share_presence sp
             JOIN user_profiles up ON up.user_id = sp.user_id
             WHERE sp.item_type = :t AND sp.item_id = :iid
               AND sp.last_seen_at >= DATE_SUB(NOW(), INTERVAL 45 SECOND)
               AND sp.user_id != :uid'
        );
        $list->execute([':t' => $itemType, ':iid' => $itemId, ':uid' => $userId]);
        return $list->fetchAll();
    }

    /**
     * Per-block Last-Write-Wins merge with version tracking and conflict detection.
     */
    public static function mergeBlocksLww(array $serverBlocks, array $clientBlocks): array
    {
        $byId = [];
        foreach ($serverBlocks as $b) {
            if (isset($b['id'])) {
                $byId[$b['id']] = $b;
            }
        }

        $conflicts = [];
        foreach ($clientBlocks as $cb) {
            $id = (string) ($cb['id'] ?? '');
            if ($id === '') continue;
            $clientVer = (int) ($cb['version'] ?? 1);
            if (!isset($byId[$id])) {
                $byId[$id] = $cb;
                continue;
            }
            $sb = $byId[$id];
            $serverVer = (int) ($sb['version'] ?? 1);
            if ($clientVer >= $serverVer) {
                $byId[$id] = array_merge($cb, ['version' => max($clientVer, $serverVer) + 1]);
            } elseif (($sb['text'] ?? '') !== ($cb['text'] ?? '')) {
                $conflicts[] = [
                    'block_id' => $id,
                    'kept' => $sb,
                    'discarded' => $cb,
                ];
            }
        }
        return ['blocks' => array_values($byId), 'conflicts' => $conflicts];
    }
}
