<?php
declare(strict_types=1);

/**
 * Granular Privacy Matrix & "View As" Preview Controller
 */
final class PrivacyController
{
    private const VISIBILITY_VALUES = ['nobody', 'close_friends', 'friends'];

    public static function show(PDO $pdo, string $userId): void
    {
        $user = User::findById($pdo, $userId);
        if (!$user) {
            jsonError('NOT_FOUND', 'User not found.', 404);
        }
        $profile = UserProfile::ensureProfileExists($pdo, $userId, $user['email']);
        $privacy = UserProfile::getPrivacySettings($pdo, $userId);

        jsonResponse([
            'ok' => true,
            'privacy_mode' => $profile['privacy_mode'],
            'is_minor_restricted' => !empty($profile['is_minor_restricted']),
            'settings' => $privacy,
        ]);
    }

    public static function update(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $user = User::findById($pdo, $userId);
        if (!$user) {
            jsonError('NOT_FOUND', 'User not found.', 404);
        }
        $profile = UserProfile::ensureProfileExists($pdo, $userId, $user['email']);
        $current = UserProfile::getPrivacySettings($pdo, $userId);

        if (isset($body['privacy_mode'])) {
            $mode = (string) $body['privacy_mode'];
            if (!in_array($mode, ['private', 'friends', 'public'], true)) {
                jsonError('INVALID_PRIVACY_MODE', 'Invalid privacy mode.', 422);
            }
            if (!empty($profile['is_minor_restricted']) && $mode === 'public') {
                jsonError('MINOR_RESTRICTION', 'Public profile mode is disabled for ages 13-17.', 403);
            }
            $pdo->prepare('UPDATE user_profiles SET privacy_mode = :m WHERE user_id = :uid')
                ->execute([':m' => $mode, ':uid' => $userId]);
        }

        $fields = [
            'streak_visibility',
            'habit_visibility',
            'ring_visibility',
            'task_count_visibility',
            'activity_visibility',
        ];
        $updates = [];
        foreach ($fields as $f) {
            $val = isset($body[$f]) ? (string) $body[$f] : (string) $current[$f];
            if (!in_array($val, self::VISIBILITY_VALUES, true)) {
                jsonError('INVALID_VISIBILITY', "Invalid visibility value for {$f}.", 422);
            }
            $updates[$f] = $val;
        }

        $stmt = $pdo->prepare(
            'UPDATE privacy_settings
             SET streak_visibility = :sv,
                 habit_visibility = :hv,
                 ring_visibility = :rv,
                 task_count_visibility = :tv,
                 activity_visibility = :av,
                 show_online_status = :online,
                 hide_from_leaderboards = :hide_lb,
                 disable_gamification = :no_game,
                 allow_nudges = :nudges
             WHERE user_id = :uid'
        );
        $stmt->execute([
            ':sv' => $updates['streak_visibility'],
            ':hv' => $updates['habit_visibility'],
            ':rv' => $updates['ring_visibility'],
            ':tv' => $updates['task_count_visibility'],
            ':av' => $updates['activity_visibility'],
            ':online' => isset($body['show_online_status']) ? (!empty($body['show_online_status']) ? 1 : 0) : (int) $current['show_online_status'],
            ':hide_lb' => isset($body['hide_from_leaderboards']) ? (!empty($body['hide_from_leaderboards']) ? 1 : 0) : (int) $current['hide_from_leaderboards'],
            ':no_game' => isset($body['disable_gamification']) ? (!empty($body['disable_gamification']) ? 1 : 0) : (int) $current['disable_gamification'],
            ':nudges' => isset($body['allow_nudges']) ? (!empty($body['allow_nudges']) ? 1 : 0) : (int) $current['allow_nudges'],
            ':uid' => $userId,
        ]);

        self::show($pdo, $userId);
    }

    public static function preview(PDO $pdo, string $userId): void
    {
        $as = (string) ($_GET['as'] ?? 'friend');
        $user = User::findById($pdo, $userId);
        if (!$user) {
            jsonError('NOT_FOUND', 'User not found.', 404);
        }
        $profile = UserProfile::ensureProfileExists($pdo, $userId, $user['email']);
        $privacy = UserProfile::getPrivacySettings($pdo, $userId);

        if ($as === 'public') {
            $visible = $profile['privacy_mode'] === 'public' && empty($profile['is_minor_restricted']);
            jsonResponse([
                'ok' => true,
                'view_as' => 'public',
                'can_view_profile' => $visible,
                'profile' => $visible ? ProfileController::formatProfile($profile, 0, false) : null,
                'visible_sections' => $visible ? ['bio', 'level', 'points', 'public_paintings'] : [],
            ]);
        }

        // Preview as a regular friend
        $canViewProfile = in_array($profile['privacy_mode'], ['private', 'friends', 'public'], true);
        $sections = [];
        if ($profile['privacy_mode'] !== 'private') {
            $sections[] = 'bio';
            $sections[] = 'level';
            $sections[] = 'points';
        }
        foreach (['streak_visibility' => 'streaks', 'habit_visibility' => 'habits', 'ring_visibility' => 'completion_ring', 'task_count_visibility' => 'task_counts', 'activity_visibility' => 'activity_feed'] as $col => $label) {
            if (($privacy[$col] ?? 'nobody') === 'friends') {
                $sections[] = $label;
            }
        }

        jsonResponse([
            'ok' => true,
            'view_as' => 'friend',
            'can_view_profile' => $canViewProfile,
            'profile' => ProfileController::formatProfile($profile, 0, false),
            'visible_sections' => $sections,
        ]);
    }
}
