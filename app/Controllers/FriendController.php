<?php
declare(strict_types=1);

/**
 * Friends, Requests, Blocks, Mutes, Invites, Contact-Hash Match & Nudge Controller
 */
final class FriendController
{
    private static function requireVerifiedEmail(PDO $pdo, string $userId): array
    {
        $user = User::findById($pdo, $userId);
        if (!$user) {
            jsonError('NOT_FOUND', 'User not found.', 404);
        }
        $profile = UserProfile::ensureProfileExists($pdo, $userId, $user['email']);
        if (empty($profile['email_verified_at'])) {
            jsonError('EMAIL_VERIFICATION_REQUIRED', 'Please verify your email address before adding friends.', 403);
        }
        return $profile;
    }

    public static function index(PDO $pdo, string $userId): void
    {
        $q = trim((string) ($_GET['q'] ?? ''));
        $friends = Friendship::listFriends($pdo, $userId, $q);
        $pending = Friendship::listPending($pdo, $userId);

        $blocksStmt = $pdo->prepare(
            'SELECT ub.blocked_id AS user_id, up.username, up.display_name
             FROM user_blocks ub
             JOIN user_profiles up ON up.user_id = ub.blocked_id
             WHERE ub.blocker_id = :uid'
        );
        $blocksStmt->execute([':uid' => $userId]);

        $mutesStmt = $pdo->prepare(
            'SELECT um.muted_id AS user_id, up.username, up.display_name
             FROM user_mutes um
             JOIN user_profiles up ON up.user_id = um.muted_id
             WHERE um.muter_id = :uid'
        );
        $mutesStmt->execute([':uid' => $userId]);

        jsonResponse([
            'ok' => true,
            'friends' => $friends,
            'incoming' => $pending['incoming'],
            'outgoing' => $pending['outgoing'],
            'blocked' => $blocksStmt->fetchAll(),
            'muted' => $mutesStmt->fetchAll(),
        ]);
    }

    public static function search(PDO $pdo, string $userId): void
    {
        $q = ltrim(trim((string) ($_GET['q'] ?? '')), '@');
        if (strlen($q) < 3) {
            jsonResponse(['ok' => true, 'results' => []]);
        }

        // Exact username match (or prefix when >= 3 chars, excluding blocked users)
        $stmt = $pdo->prepare(
            'SELECT up.user_id, up.username, up.display_name, up.avatar_path, up.privacy_mode
             FROM user_profiles up
             WHERE up.username_lower = :exact
               AND up.user_id != :uid
               AND NOT EXISTS (
                 SELECT 1 FROM user_blocks ub
                 WHERE (ub.blocker_id = :uid_b1 AND ub.blocked_id = up.user_id)
                    OR (ub.blocker_id = up.user_id AND ub.blocked_id = :uid_b2)
               )
             LIMIT 5'
        );
        $stmt->execute([
            ':exact' => strtolower($q),
            ':uid' => $userId,
            ':uid_b1' => $userId,
            ':uid_b2' => $userId,
        ]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['mutual_count'] = Friendship::mutualFriendsCount($pdo, $userId, $r['user_id']);
        }
        jsonResponse(['ok' => true, 'results' => $rows]);
    }

    public static function suggestions(PDO $pdo, string $userId): void
    {
        jsonResponse(['ok' => true, 'suggestions' => Friendship::suggestions($pdo, $userId)]);
    }

    public static function sendRequest(PDO $pdo, string $userId): void
    {
        $senderProfile = self::requireVerifiedEmail($pdo, $userId);
        $body = readJsonBody();
        $username = ltrim(trim((string) ($body['username'] ?? '')), '@');
        $targetId = trim((string) ($body['user_id'] ?? ''));
        $message = (string) ($body['message'] ?? '');

        if ($targetId === '' && $username !== '') {
            $target = UserProfile::findByUsername($pdo, $username);
            if (!$target) {
                jsonError('NOT_FOUND', 'No Veilnote user found with that username.', 404);
            }
            $targetId = $target['user_id'];
        }
        if ($targetId === '') {
            jsonError('MISSING_TARGET', 'Username or user_id is required.', 422);
        }

        Friendship::sendRequest($pdo, $userId, $targetId, $message);
        Notification::create($pdo, $targetId, 'friend_request', $userId, [
            'text' => "{$senderProfile['display_name']} (@{$senderProfile['username']}) sent you a friend request",
            'username' => $senderProfile['username'],
            'message' => mb_substr(trim($message), 0, 140),
        ]);

        jsonResponse(['ok' => true], 201);
    }

    public static function accept(PDO $pdo, string $userId, string $requesterId): void
    {
        $accepter = self::requireVerifiedEmail($pdo, $userId);
        Friendship::acceptRequest($pdo, $userId, $requesterId);
        PointsService::awardForFriendship($pdo, $userId, $requesterId);
        Notification::create($pdo, $requesterId, 'friend_accepted', $userId, [
            'text' => "{$accepter['display_name']} (@{$accepter['username']}) accepted your friend request",
            'username' => $accepter['username'],
        ]);
        jsonResponse(['ok' => true]);
    }

    public static function decline(PDO $pdo, string $userId, string $requesterId): void
    {
        Friendship::removeRelation($pdo, $userId, $requesterId);
        jsonResponse(['ok' => true]);
    }

    public static function cancel(PDO $pdo, string $userId, string $targetId): void
    {
        Friendship::removeRelation($pdo, $userId, $targetId);
        jsonResponse(['ok' => true]);
    }

    public static function remove(PDO $pdo, string $userId, string $friendId): void
    {
        Friendship::removeRelation($pdo, $userId, $friendId);
        jsonResponse(['ok' => true]);
    }

    public static function createInvite(PDO $pdo, string $userId): void
    {
        self::requireVerifiedEmail($pdo, $userId);
        $code = bin2hex(random_bytes(8));
        $expiresAt = date('Y-m-d H:i:s', time() + (7 * 86400));
        $stmt = $pdo->prepare(
            'INSERT INTO invite_links (id, user_id, code, max_uses, expires_at)
             VALUES (:id, :uid, :code, 10, :exp)'
        );
        $stmt->execute([
            ':id' => generateUuidV4(),
            ':uid' => $userId,
            ':code' => $code,
            ':exp' => $expiresAt,
        ]);
        $appUrl = rtrim(envValue('APP_URL', 'http://localhost:8000'), '/');
        jsonResponse([
            'ok' => true,
            'code' => $code,
            'invite_url' => "{$appUrl}/?invite={$code}",
            'expires_at' => $expiresAt,
        ], 201);
    }

    public static function acceptInvite(PDO $pdo, string $userId, string $code): void
    {
        $accepter = self::requireVerifiedEmail($pdo, $userId);
        $stmt = $pdo->prepare(
            'SELECT * FROM invite_links WHERE code = :code AND expires_at > NOW() AND uses_count < max_uses LIMIT 1'
        );
        $stmt->execute([':code' => $code]);
        $invite = $stmt->fetch();
        if (!$invite) {
            jsonError('INVALID_INVITE', 'Invite link is invalid or expired.', 404);
        }
        $inviterId = $invite['user_id'];
        if ($inviterId === $userId) {
            jsonError('INVALID_FRIEND', 'You cannot accept your own invite.', 422);
        }
        if (PolicyService::isBlocked($pdo, $userId, $inviterId)) {
            jsonError('INVALID_INVITE', 'Invite link is invalid or expired.', 404);
        }

        // Direct mutual friendship via invite link
        $pdo->beginTransaction();
        try {
            $ins = $pdo->prepare(
                "INSERT IGNORE INTO friendships (id, user_id, friend_id, status, requested_by, accepted_at)
                 VALUES (:id, :u, :f, 'accepted', :req, NOW())"
            );
            $ins->execute([':id' => generateUuidV4(), ':u' => $userId, ':f' => $inviterId, ':req' => $inviterId]);
            $ins->execute([':id' => generateUuidV4(), ':u' => $inviterId, ':f' => $userId, ':req' => $inviterId]);
            $pdo->prepare('UPDATE invite_links SET uses_count = uses_count + 1 WHERE id = :id')
                ->execute([':id' => $invite['id']]);
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }

        Notification::create($pdo, $inviterId, 'friend_accepted', $userId, [
            'text' => "{$accepter['display_name']} (@{$accepter['username']}) joined via your invite link",
            'username' => $accepter['username'],
        ]);

        jsonResponse(['ok' => true]);
    }

    public static function matchContactHashes(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $myHash = strtolower(trim((string) ($body['my_phone_hash'] ?? '')));
        $hashes = $body['contact_hashes'] ?? [];

        if ($myHash !== '' && preg_match('/^[a-f0-9]{64}$/', $myHash)) {
            $pdo->prepare('INSERT IGNORE INTO phone_contact_hashes (user_id, phone_hash) VALUES (:uid, :h)')
                ->execute([':uid' => $userId, ':h' => $myHash]);
        }
        if (!is_array($hashes) || $hashes === []) {
            jsonResponse(['ok' => true, 'matches' => []]);
        }

        $clean = [];
        foreach (array_slice($hashes, 0, 200) as $h) {
            if (is_string($h) && preg_match('/^[a-f0-9]{64}$/i', $h)) {
                $clean[] = strtolower($h);
            }
        }
        if ($clean === []) {
            jsonResponse(['ok' => true, 'matches' => []]);
        }

        $placeholders = implode(',', array_fill(0, count($clean), '?'));
        $stmt = $pdo->prepare(
            "SELECT DISTINCT up.user_id, up.username, up.display_name, up.avatar_path
             FROM phone_contact_hashes pch
             JOIN user_profiles up ON up.user_id = pch.user_id
             WHERE pch.phone_hash IN ({$placeholders})
               AND pch.user_id != ?
               AND NOT EXISTS (
                 SELECT 1 FROM user_blocks ub
                 WHERE (ub.blocker_id = ? AND ub.blocked_id = pch.user_id)
                    OR (ub.blocker_id = pch.user_id AND ub.blocked_id = ?)
               )
             LIMIT 25"
        );
        $stmt->execute(array_merge($clean, [$userId, $userId, $userId]));
        jsonResponse(['ok' => true, 'matches' => $stmt->fetchAll()]);
    }

    public static function nudge(PDO $pdo, string $userId, string $friendId): void
    {
        if (!PolicyService::isFriend($pdo, $userId, $friendId)) {
            jsonError('NOT_FOUND', 'Friend not found.', 404);
        }
        $priv = UserProfile::getPrivacySettings($pdo, $friendId);
        if (empty($priv['allow_nudges'])) {
            jsonError('NUDGES_DISABLED', 'This friend has disabled nudges.', 403);
        }

        $today = date('Y-m-d');
        $chk = $pdo->prepare('SELECT 1 FROM nudges WHERE sender_id = :s AND recipient_id = :r AND sent_date = :d LIMIT 1');
        $chk->execute([':s' => $userId, ':r' => $friendId, ':d' => $today]);
        if ($chk->fetchColumn()) {
            jsonError('NUDGE_LIMIT', 'You can send one gentle nudge per friend per day.', 429);
        }

        $pdo->prepare('INSERT INTO nudges (id, sender_id, recipient_id, sent_date) VALUES (:id, :s, :r, :d)')
            ->execute([':id' => generateUuidV4(), ':s' => $userId, ':r' => $friendId, ':d' => $today]);

        $sender = UserProfile::findByUserId($pdo, $userId);
        $name = $sender['display_name'] ?? 'A friend';
        Notification::create($pdo, $friendId, 'nudge', $userId, [
            'text' => "{$name} sent you a gentle nudge for today's rituals",
        ]);

        jsonResponse(['ok' => true]);
    }

    public static function toggleCloseFriend(PDO $pdo, string $userId, string $friendId): void
    {
        if (!PolicyService::isFriend($pdo, $userId, $friendId)) {
            jsonError('NOT_FOUND', 'Friend not found.', 404);
        }
        $gStmt = $pdo->prepare('SELECT id FROM friend_groups WHERE owner_id = :uid LIMIT 1');
        $gStmt->execute([':uid' => $userId]);
        $groupId = $gStmt->fetchColumn();
        if (!$groupId) {
            $groupId = generateUuidV4();
            $pdo->prepare("INSERT INTO friend_groups (id, owner_id, name) VALUES (:id, :uid, 'Close friends')")
                ->execute([':id' => $groupId, ':uid' => $userId]);
        }

        $chk = $pdo->prepare('SELECT 1 FROM friend_group_members WHERE group_id = :gid AND friend_id = :fid LIMIT 1');
        $chk->execute([':gid' => $groupId, ':fid' => $friendId]);
        if ($chk->fetchColumn()) {
            $pdo->prepare('DELETE FROM friend_group_members WHERE group_id = :gid AND friend_id = :fid')
                ->execute([':gid' => $groupId, ':fid' => $friendId]);
            jsonResponse(['ok' => true, 'is_close_friend' => false]);
        }

        $pdo->prepare('INSERT INTO friend_group_members (group_id, friend_id) VALUES (:gid, :fid)')
            ->execute([':gid' => $groupId, ':fid' => $friendId]);
        jsonResponse(['ok' => true, 'is_close_friend' => true]);
    }

    public static function block(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $targetId = trim((string) ($body['user_id'] ?? ''));
        if ($targetId === '' || $targetId === $userId) {
            jsonError('INVALID_TARGET', 'Invalid user.', 422);
        }
        $pdo->prepare('INSERT IGNORE INTO user_blocks (blocker_id, blocked_id) VALUES (:u, :b)')
            ->execute([':u' => $userId, ':b' => $targetId]);
        Friendship::removeRelation($pdo, $userId, $targetId);
        jsonResponse(['ok' => true]);
    }

    public static function unblock(PDO $pdo, string $userId, string $targetId): void
    {
        $pdo->prepare('DELETE FROM user_blocks WHERE blocker_id = :u AND blocked_id = :b')
            ->execute([':u' => $userId, ':b' => $targetId]);
        jsonResponse(['ok' => true]);
    }

    public static function mute(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $targetId = trim((string) ($body['user_id'] ?? ''));
        if ($targetId === '' || $targetId === $userId) {
            jsonError('INVALID_TARGET', 'Invalid user.', 422);
        }
        $pdo->prepare('INSERT IGNORE INTO user_mutes (muter_id, muted_id) VALUES (:u, :m)')
            ->execute([':u' => $userId, ':m' => $targetId]);
        jsonResponse(['ok' => true]);
    }

    public static function unmute(PDO $pdo, string $userId, string $targetId): void
    {
        $pdo->prepare('DELETE FROM user_mutes WHERE muter_id = :u AND muted_id = :m')
            ->execute([':u' => $userId, ':m' => $targetId]);
        jsonResponse(['ok' => true]);
    }
}
