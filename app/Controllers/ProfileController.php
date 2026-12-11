<?php
declare(strict_types=1);

/**
 * Profile, Username, Avatar, Export & 14-day Account Deletion Controller
 */
final class ProfileController
{
    public static function usernameCheck(PDO $pdo): void
    {
        $username = trim((string) ($_GET['u'] ?? ''));
        $err = UserProfile::validateUsername($username);
        if ($err !== null) {
            jsonResponse([
                'ok' => true,
                'available' => false,
                'reason' => $err,
            ]);
        }

        $currentUserId = !empty($_SESSION['user_id']) ? (string) $_SESSION['user_id'] : null;
        $available = UserProfile::isUsernameAvailable($pdo, $username, $currentUserId);
        jsonResponse([
            'ok' => true,
            'available' => $available,
            'reason' => $available ? null : 'Username is already taken.',
        ]);
    }

    public static function me(PDO $pdo, string $userId): void
    {
        $user = User::findById($pdo, $userId);
        if (!$user) {
            jsonError('NOT_FOUND', 'User not found.', 404);
        }
        $profile = UserProfile::ensureProfileExists($pdo, $userId, $user['email']);
        $privacy = UserProfile::getPrivacySettings($pdo, $userId);

        $friendCount = 0;
        try {
            $fStmt = $pdo->prepare("SELECT COUNT(*) FROM friendships WHERE user_id = :uid AND status = 'accepted'");
            $fStmt->execute([':uid' => $userId]);
            $friendCount = (int) $fStmt->fetchColumn();
        } catch (PDOException) {
            $friendCount = 0;
        }

        jsonResponse([
            'ok' => true,
            'profile' => self::formatProfile($profile, $friendCount, true),
            'privacy' => $privacy,
        ]);
    }

    public static function updateMe(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $user = User::findById($pdo, $userId);
        if (!$user) {
            jsonError('NOT_FOUND', 'User not found.', 404);
        }
        $current = UserProfile::ensureProfileExists($pdo, $userId, $user['email']);

        $username = isset($body['username']) ? trim((string) $body['username']) : $current['username'];
        $displayName = isset($body['display_name']) ? trim((string) $body['display_name']) : $current['display_name'];
        $bio = isset($body['bio']) ? trim((string) $body['bio']) : (string) $current['bio'];
        $privacyMode = isset($body['privacy_mode']) ? (string) $body['privacy_mode'] : $current['privacy_mode'];

        $uErr = UserProfile::validateUsername($username);
        if ($uErr !== null) {
            jsonError('INVALID_USERNAME', $uErr, 422);
        }
        if (!UserProfile::isUsernameAvailable($pdo, $username, $userId)) {
            jsonError('USERNAME_TAKEN', 'This username is already taken.', 409);
        }

        if ($displayName === '' || mb_strlen($displayName) > 60) {
            jsonError('INVALID_DISPLAY_NAME', 'Display name must be 1-60 characters.', 422);
        }
        if (UserProfile::containsDisallowedText($displayName) || UserProfile::containsDisallowedText($bio)) {
            jsonError('DISALLOWED_TEXT', 'Profile text contains disallowed language.', 422);
        }
        if (mb_strlen($bio) > 160) {
            jsonError('BIO_TOO_LONG', 'Bio must be 160 characters or fewer.', 422);
        }

        $allowedModes = ['private', 'friends', 'public'];
        if (!in_array($privacyMode, $allowedModes, true)) {
            jsonError('INVALID_PRIVACY_MODE', 'Invalid privacy mode.', 422);
        }
        if (!empty($current['is_minor_restricted']) && $privacyMode === 'public') {
            jsonError('MINOR_RESTRICTION', 'Public profiles are disabled for ages 13-17.', 403);
        }

        $stmt = $pdo->prepare(
            'UPDATE user_profiles
             SET username = :uname, username_lower = :ulower, display_name = :dname, bio = :bio, privacy_mode = :pmode
             WHERE user_id = :uid'
        );
        $stmt->execute([
            ':uname' => $username,
            ':ulower' => strtolower($username),
            ':dname' => $displayName,
            ':bio' => $bio,
            ':pmode' => $privacyMode,
            ':uid' => $userId,
        ]);

        self::me($pdo, $userId);
    }

    public static function uploadAvatar(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $dataUrl = (string) ($body['avatar_data_url'] ?? '');
        if ($dataUrl === '') {
            jsonError('MISSING_IMAGE', 'Avatar image is required.', 422);
        }
        $path = MediaService::processAvatarDataUrl($userId, $dataUrl);

        $stmt = $pdo->prepare('UPDATE user_profiles SET avatar_path = :path WHERE user_id = :uid');
        $stmt->execute([':path' => $path, ':uid' => $userId]);

        jsonResponse(['ok' => true, 'avatar_path' => $path]);
    }

    public static function show(PDO $pdo, ?string $viewerId, string $username): void
    {
        $target = UserProfile::findByUsername($pdo, $username);
        if (!$target) {
            jsonError('NOT_FOUND', 'Profile not found.', 404);
        }

        if (!PolicyService::canViewProfile($pdo, $viewerId, $target)) {
            if ($viewerId !== null && PolicyService::isBlocked($pdo, $viewerId, $target['user_id'])) {
                jsonError('NOT_FOUND', 'Profile not found.', 404);
            }
            jsonResponse([
                'ok' => true,
                'restricted' => true,
                'profile' => [
                    'username' => $target['username'],
                    'display_name' => $target['display_name'],
                    'avatar_path' => $target['avatar_path'],
                    'privacy_mode' => $target['privacy_mode'],
                ],
            ]);
        }

        $isOwner = $viewerId === $target['user_id'];
        $isPrivateMode = $target['privacy_mode'] === 'private' && !$isOwner;
        $friendCount = 0;
        try {
            $fStmt = $pdo->prepare("SELECT COUNT(*) FROM friendships WHERE user_id = :uid AND status = 'accepted'");
            $fStmt->execute([':uid' => $target['user_id']]);
            $friendCount = (int) $fStmt->fetchColumn();
        } catch (PDOException) {
            $friendCount = 0;
        }

        $formatted = self::formatProfile($target, $friendCount, $isOwner);
        if ($isPrivateMode) {
            $formatted['bio'] = '';
            $formatted['paintings'] = [];
            $formatted['badges'] = [];
        }

        jsonResponse([
            'ok' => true,
            'restricted' => false,
            'profile' => $formatted,
        ]);
    }

    public static function exportData(PDO $pdo, string $userId): void
    {
        $user = User::findById($pdo, $userId);
        if (!$user) {
            jsonError('NOT_FOUND', 'User not found.', 404);
        }
        $profile = UserProfile::findByUserId($pdo, $userId);
        $privacy = UserProfile::getPrivacySettings($pdo, $userId);

        $friends = [];
        try {
            $stmt = $pdo->prepare('SELECT * FROM friendships WHERE user_id = :uid');
            $stmt->execute([':uid' => $userId]);
            $friends = $stmt->fetchAll();
        } catch (PDOException) {
            $friends = [];
        }

        $sharedNotes = [];
        try {
            $stmt = $pdo->prepare('SELECT * FROM shared_notes WHERE owner_id = :uid1 OR shared_with_id = :uid2');
            $stmt->execute([':uid1' => $userId, ':uid2' => $userId]);
            $sharedNotes = $stmt->fetchAll();
        } catch (PDOException) {
            $sharedNotes = [];
        }

        jsonResponse([
            'ok' => true,
            'exported_at' => date('c'),
            'social_data' => [
                'account' => ['id' => $user['id'], 'email' => $user['email'], 'created_at' => $user['created_at']],
                'profile' => $profile,
                'privacy_settings' => $privacy,
                'friendships' => $friends,
                'shared_notes' => $sharedNotes,
            ],
        ]);
    }

    public static function requestDelete(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $password = (string) ($body['password'] ?? '');
        $confirm = (string) ($body['confirm'] ?? '');
        if ($confirm !== 'DELETE') {
            jsonError('CONFIRMATION_REQUIRED', 'Type DELETE to confirm account deletion.', 422);
        }
        $user = User::findWithPasswordById($pdo, $userId);
        if (!$user || !password_verify($password, $user['password_hash'])) {
            jsonError('INVALID_CREDENTIALS', 'Password is incorrect.', 401);
        }

        $scheduled = date('Y-m-d H:i:s', time() + (14 * 86400));
        $stmt = $pdo->prepare(
            'UPDATE user_profiles
             SET deletion_requested_at = NOW(), deletion_scheduled_at = :sched
             WHERE user_id = :uid'
        );
        $stmt->execute([':sched' => $scheduled, ':uid' => $userId]);

        jsonResponse([
            'ok' => true,
            'deletion_scheduled_at' => $scheduled,
        ]);
    }

    public static function cancelDelete(PDO $pdo, string $userId): void
    {
        $stmt = $pdo->prepare(
            'UPDATE user_profiles
             SET deletion_requested_at = NULL, deletion_scheduled_at = NULL
             WHERE user_id = :uid'
        );
        $stmt->execute([':uid' => $userId]);
        jsonResponse(['ok' => true]);
    }

    public static function formatProfile(array $row, int $friendCount, bool $includePrivate): array
    {
        $out = [
            'user_id' => $row['user_id'],
            'username' => $row['username'],
            'display_name' => $row['display_name'],
            'avatar_path' => $row['avatar_path'],
            'bio' => $row['bio'],
            'privacy_mode' => $row['privacy_mode'],
            'joined_at' => $row['joined_at'] ?? $row['created_at'],
            'level' => (int) ($row['level'] ?? 1),
            'total_points' => (int) ($row['total_points'] ?? 0),
            'best_streak' => (int) ($row['best_streak'] ?? 0),
            'friend_count' => $friendCount,
            'is_minor_restricted' => !empty($row['is_minor_restricted']),
            'email_verified' => !empty($row['email_verified_at']),
            'paintings' => [],
            'badges' => [],
        ];
        if ($includePrivate) {
            $out['email'] = $row['email'] ?? null;
            $out['age_band'] = $row['age_band'] ?? '18_plus';
            $out['deletion_requested_at'] = $row['deletion_requested_at'] ?? null;
            $out['deletion_scheduled_at'] = $row['deletion_scheduled_at'] ?? null;
        }
        return $out;
    }
}
