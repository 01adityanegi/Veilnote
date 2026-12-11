<?php
declare(strict_types=1);

/**
 * Sharing, Permissions, Presence, Collab Merge & Copy-Link Controller
 */
final class ShareController
{
    public static function withMe(PDO $pdo, string $userId): void
    {
        jsonResponse(['ok' => true, 'items' => ShareGrant::listSharedWithMe($pdo, $userId)]);
    }

    public static function byMe(PDO $pdo, string $userId): void
    {
        jsonResponse(['ok' => true, 'items' => ShareGrant::listSharedByMe($pdo, $userId)]);
    }

    public static function store(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $itemType = (string) ($body['item_type'] ?? 'note');
        $itemId = trim((string) ($body['item_id'] ?? ''));
        $granteeId = trim((string) ($body['grantee_id'] ?? ''));
        $permission = (string) ($body['permission'] ?? 'view');
        $isE2ee = !empty($body['is_e2ee']);
        $e2eeCiphertext = $isE2ee ? (string) ($body['e2ee_ciphertext'] ?? '') : null;
        $copyLink = !empty($body['copy_link']);
        $expiresDays = isset($body['expires_days']) ? (int) $body['expires_days'] : 0;

        if (!in_array($permission, ['view', 'comment', 'edit'], true)) {
            jsonError('INVALID_PERMISSION', 'Permission must be view, comment, or edit.', 422);
        }
        if ($isE2ee) {
            $permission = 'view'; // E2EE share mode is strictly view-only
        }

        $item = ShareGrant::assertShareable($pdo, $userId, $itemType, $itemId);
        $expiresAt = $expiresDays > 0 ? date('Y-m-d H:i:s', time() + (min(365, $expiresDays) * 86400)) : null;

        if ($copyLink) {
            if ($expiresAt === null) {
                jsonError('EXPIRY_REQUIRED', 'Copy-link sharing requires an expiry date.', 422);
            }
            $rawToken = bin2hex(random_bytes(24));
            $tokenHash = hash('sha256', $rawToken);
            $grantId = generateUuidV4();
            $stmt = $pdo->prepare(
                'INSERT INTO share_grants
                 (id, item_type, item_id, owner_id, grantee_id, share_token_hash, permission, is_e2ee, e2ee_ciphertext, expires_at)
                 VALUES (:id, :t, :iid, :oid, NULL, :thash, "view", :e2ee, :cipher, :exp)'
            );
            $stmt->execute([
                ':id' => $grantId,
                ':t' => $itemType,
                ':iid' => $itemId,
                ':oid' => $userId,
                ':thash' => $tokenHash,
                ':e2ee' => $isE2ee ? 1 : 0,
                ':cipher' => $e2eeCiphertext,
                ':exp' => $expiresAt,
            ]);
            ShareGrant::recordActivity($pdo, $itemType, $itemId, $userId, 'created_link_share');
            $appUrl = rtrim(envValue('APP_URL', 'http://localhost:8000'), '/');
            jsonResponse([
                'ok' => true,
                'grant_id' => $grantId,
                'share_url' => "{$appUrl}/?share={$rawToken}",
                'expires_at' => $expiresAt,
            ], 201);
        }

        if ($granteeId === '' || $granteeId === $userId) {
            jsonError('INVALID_GRANTEE', 'Choose a valid friend to share with.', 422);
        }
        if (!PolicyService::isFriend($pdo, $userId, $granteeId)) {
            jsonError('FRIENDS_ONLY', 'You can only share items with accepted friends.', 403);
        }

        $grantId = generateUuidV4();
        $stmt = $pdo->prepare(
            'INSERT INTO share_grants
             (id, item_type, item_id, owner_id, grantee_id, permission, is_e2ee, e2ee_ciphertext, expires_at)
             VALUES (:id, :t, :iid, :oid, :gid, :perm, :e2ee, :cipher, :exp)'
        );
        $stmt->execute([
            ':id' => $grantId,
            ':t' => $itemType,
            ':iid' => $itemId,
            ':oid' => $userId,
            ':gid' => $granteeId,
            ':perm' => $permission,
            ':e2ee' => $isE2ee ? 1 : 0,
            ':cipher' => $e2eeCiphertext,
            ':exp' => $expiresAt,
        ]);

        ShareGrant::recordActivity($pdo, $itemType, $itemId, $userId, 'shared_with_friend', [
            'grantee_id' => $granteeId,
            'permission' => $permission,
        ]);

        $ownerProf = UserProfile::findByUserId($pdo, $userId);
        $ownerName = $ownerProf['display_name'] ?? 'A friend';
        $title = $isE2ee ? 'an encrypted note' : ($item['title'] ?? 'an item');
        Notification::create($pdo, $granteeId, 'shared_item', $userId, [
            'text' => "{$ownerName} shared {$title} ({$permission})",
            'item_type' => $itemType,
            'item_id' => $itemId,
        ]);

        jsonResponse(['ok' => true, 'grant_id' => $grantId], 201);
    }

    public static function update(PDO $pdo, string $userId, string $grantId): void
    {
        $body = readJsonBody();
        $perm = (string) ($body['permission'] ?? 'view');
        if (!in_array($perm, ['view', 'comment', 'edit'], true)) {
            jsonError('INVALID_PERMISSION', 'Invalid permission.', 422);
        }
        $stmt = $pdo->prepare(
            'UPDATE share_grants SET permission = :p WHERE id = :id AND owner_id = :oid AND revoked_at IS NULL'
        );
        $stmt->execute([':p' => $perm, ':id' => $grantId, ':oid' => $userId]);
        if ($stmt->rowCount() === 0) {
            jsonError('NOT_FOUND', 'Share grant not found.', 404);
        }
        jsonResponse(['ok' => true]);
    }

    public static function revoke(PDO $pdo, string $userId, string $grantId): void
    {
        $stmt = $pdo->prepare(
            'UPDATE share_grants SET revoked_at = NOW() WHERE id = :id AND owner_id = :oid AND revoked_at IS NULL'
        );
        $stmt->execute([':id' => $grantId, ':oid' => $userId]);
        if ($stmt->rowCount() === 0) {
            jsonError('NOT_FOUND', 'Share grant not found.', 404);
        }
        jsonResponse(['ok' => true]);
    }

    public static function showItem(PDO $pdo, string $userId, string $itemType, string $itemId): void
    {
        $perm = PolicyService::getSharePermission($pdo, $userId, $itemType, $itemId);
        if (!PolicyService::canSharePermSatisfy($perm, 'view')) {
            jsonError('FORBIDDEN', 'You do not have access to this shared item.', 403);
        }

        $table = $itemType === 'board' ? 'boards' : 'notes';
        $stmt = $pdo->prepare("SELECT * FROM {$table} WHERE id = :id AND vault_id IS NULL AND deleted_at IS NULL LIMIT 1");
        $stmt->execute([':id' => $itemId]);
        $item = $stmt->fetch();
        if (!$item) {
            jsonError('NOT_FOUND', 'Item not found.', 404);
        }

        $presence = ShareGrant::touchPresence($pdo, $itemType, $itemId, $userId);
        $actStmt = $pdo->prepare(
            'SELECT sal.*, up.username, up.display_name
             FROM share_activity_log sal
             JOIN user_profiles up ON up.user_id = sal.actor_id
             WHERE sal.item_type = :t AND sal.item_id = :iid
             ORDER BY sal.created_at DESC LIMIT 20'
        );
        $actStmt->execute([':t' => $itemType, ':iid' => $itemId]);

        jsonResponse([
            'ok' => true,
            'permission' => $perm,
            'item' => $item,
            'presence' => $presence,
            'activity' => $actStmt->fetchAll(),
        ]);
    }

    public static function collabSync(PDO $pdo, string $userId, string $itemType, string $itemId): void
    {
        $perm = PolicyService::getSharePermission($pdo, $userId, $itemType, $itemId);
        if (!PolicyService::canSharePermSatisfy($perm, 'edit')) {
            jsonError('FORBIDDEN', 'Edit permission required.', 403);
        }

        $body = readJsonBody();
        if ($itemType === 'note' || $itemType === 'task_list') {
            $stmt = $pdo->prepare('SELECT title, body, version FROM notes WHERE id = :id AND vault_id IS NULL AND deleted_at IS NULL LIMIT 1');
            $stmt->execute([':id' => $itemId]);
            $note = $stmt->fetch();
            if (!$note) {
                jsonError('NOT_FOUND', 'Note not found.', 404);
            }

            $clientBlocks = $body['blocks'] ?? null;
            $conflicts = [];
            $nextBody = isset($body['body']) ? (string) $body['body'] : (string) $note['body'];
            if (is_array($clientBlocks)) {
                $serverBlocks = json_decode((string) ($note['body'] ?? '[]'), true);
                if (!is_array($serverBlocks)) {
                    $serverBlocks = [];
                }
                $merged = ShareGrant::mergeBlocksLww($serverBlocks, $clientBlocks);
                $nextBody = json_encode($merged['blocks'], JSON_UNESCAPED_UNICODE);
                $conflicts = $merged['conflicts'];
            }

            $nextTitle = isset($body['title']) ? mb_substr(trim((string) $body['title']), 0, 500) : (string) $note['title'];
            $upd = $pdo->prepare('UPDATE notes SET title = :t, body = :b, version = version + 1, updated_at = NOW() WHERE id = :id');
            $upd->execute([':t' => $nextTitle, ':b' => $nextBody, ':id' => $itemId]);
            ShareGrant::recordActivity($pdo, $itemType, $itemId, $userId, 'edited_item');

            jsonResponse([
                'ok' => true,
                'conflicts' => $conflicts,
                'presence' => ShareGrant::touchPresence($pdo, $itemType, $itemId, $userId),
            ]);
        }

        jsonError('UNSUPPORTED_COLLAB', 'Unsupported item type for collab.', 422);
    }

    public static function showByLink(PDO $pdo, string $rawToken): void
    {
        $hash = hash('sha256', $rawToken);
        $stmt = $pdo->prepare(
            'SELECT sg.*, up.username AS owner_username, up.display_name AS owner_display_name
             FROM share_grants sg
             JOIN user_profiles up ON up.user_id = sg.owner_id
             WHERE sg.share_token_hash = :h
               AND sg.revoked_at IS NULL
               AND (sg.expires_at IS NULL OR sg.expires_at > NOW())
             LIMIT 1'
        );
        $stmt->execute([':h' => $hash]);
        $grant = $stmt->fetch();
        if (!$grant) {
            jsonError('NOT_FOUND', 'Share link is invalid or expired.', 404);
        }

        if (!empty($grant['is_e2ee'])) {
            jsonResponse([
                'ok' => true,
                'is_e2ee' => true,
                'e2ee_ciphertext' => $grant['e2ee_ciphertext'],
                'owner' => ['username' => $grant['owner_username'], 'display_name' => $grant['owner_display_name']],
            ]);
        }

        $table = $grant['item_type'] === 'board' ? 'boards' : 'notes';
        $it = $pdo->prepare("SELECT id, title, body, updated_at FROM {$table} WHERE id = :id AND vault_id IS NULL AND deleted_at IS NULL LIMIT 1");
        $it->execute([':id' => $grant['item_id']]);
        $item = $it->fetch();
        if (!$item) {
            jsonError('NOT_FOUND', 'Shared item no longer exists.', 404);
        }

        jsonResponse([
            'ok' => true,
            'is_e2ee' => false,
            'item_type' => $grant['item_type'],
            'item' => $item,
            'owner' => ['username' => $grant['owner_username'], 'display_name' => $grant['owner_display_name']],
        ]);
    }
}
