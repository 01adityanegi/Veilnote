<?php
declare(strict_types=1);

/**
 * Veilnote REST API Front Controller
 */

require_once __DIR__ . '/../app/Config/config.php';
require_once __DIR__ . '/../app/Config/database.php';
require_once __DIR__ . '/../app/Middleware/AuthMiddleware.php';
require_once __DIR__ . '/../app/Middleware/CsrfMiddleware.php';
require_once __DIR__ . '/../app/Middleware/RateLimitMiddleware.php';
require_once __DIR__ . '/../app/Middleware/AdminMiddleware.php';
require_once __DIR__ . '/../app/Models/User.php';
require_once __DIR__ . '/../app/Models/UserProfile.php';
require_once __DIR__ . '/../app/Models/Friendship.php';
require_once __DIR__ . '/../app/Models/Notification.php';
require_once __DIR__ . '/../app/Models/ShareGrant.php';
require_once __DIR__ . '/../app/Models/Note.php';
require_once __DIR__ . '/../app/Models/Task.php';
require_once __DIR__ . '/../app/Models/Reminder.php';
require_once __DIR__ . '/../app/Models/Habit.php';
require_once __DIR__ . '/../app/Models/Vault.php';
require_once __DIR__ . '/../app/Models/Board.php';
require_once __DIR__ . '/../app/Services/SyncService.php';
require_once __DIR__ . '/../app/Services/PushService.php';
require_once __DIR__ . '/../app/Services/MailerService.php';
require_once __DIR__ . '/../app/Services/MediaService.php';
require_once __DIR__ . '/../app/Services/PolicyService.php';
require_once __DIR__ . '/../app/Services/PointsService.php';
require_once __DIR__ . '/../app/Services/RecoveryService.php';
require_once __DIR__ . '/../app/Controllers/AuthController.php';
require_once __DIR__ . '/../app/Controllers/ProfileController.php';
require_once __DIR__ . '/../app/Controllers/PrivacyController.php';
require_once __DIR__ . '/../app/Controllers/FriendController.php';
require_once __DIR__ . '/../app/Controllers/NotificationController.php';
require_once __DIR__ . '/../app/Controllers/ShareController.php';
require_once __DIR__ . '/../app/Controllers/CommentController.php';
require_once __DIR__ . '/../app/Controllers/ConsistencyController.php';
require_once __DIR__ . '/../app/Controllers/ChallengeController.php';
require_once __DIR__ . '/../app/Controllers/PointsController.php';
require_once __DIR__ . '/../app/Controllers/GalleryController.php';
require_once __DIR__ . '/../app/Controllers/ReportController.php';
require_once __DIR__ . '/../app/Controllers/AdminController.php';
require_once __DIR__ . '/../app/Controllers/NoteController.php';
require_once __DIR__ . '/../app/Controllers/TaskController.php';
require_once __DIR__ . '/../app/Controllers/ReminderController.php';
require_once __DIR__ . '/../app/Controllers/HabitController.php';
require_once __DIR__ . '/../app/Controllers/VaultController.php';
require_once __DIR__ . '/../app/Controllers/BoardController.php';
require_once __DIR__ . '/../app/Controllers/SocialController.php';
require_once __DIR__ . '/../app/Controllers/PushController.php';
require_once __DIR__ . '/../app/Controllers/SyncController.php';
require_once __DIR__ . '/../app/Controllers/GoogleAuthController.php';
require_once __DIR__ . '/../app/Controllers/RecoveryController.php';

setSecurityHeaders(true);
startSecureSession();

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$route = preg_replace('#^/api#', '', $uriPath);
$route = '/' . trim((string) $route, '/');

try {
    $pdo = Database::getConnection();

    // Token-authenticated / secret-protected push endpoints (called from closed SW or external cron pinger)
    if ($route === '/push/ack' && $method === 'POST') {
        PushController::ack($pdo);
    }
    if ($route === '/push/action' && $method === 'POST') {
        PushController::action($pdo);
    }
    if ($route === '/cron/dispatch-reminders' && $method === 'POST') {
        PushController::cronDispatch($pdo);
    }

    // Public auth routes (CSRF still verified for state-changing except initial login/register?
    // Actually client fetches /api/auth/csrf or /api/auth/me first so CSRF is always enforced!)
    CsrfMiddleware::verify();

    if ($route === '/auth/csrf' && $method === 'GET') {
        AuthController::csrf();
    }
    if ($route === '/auth/me' && $method === 'GET') {
        AuthController::me($pdo);
    }
    if ($route === '/auth/register' && $method === 'POST') {
        AuthController::register($pdo);
    }
    if ($route === '/auth/login' && $method === 'POST') {
        AuthController::login($pdo);
    }
    if ($route === '/auth/logout' && $method === 'POST') {
        AuthController::logout($pdo);
    }
    if ($route === '/auth/verify-email' && $method === 'POST') {
        AuthController::verifyEmail($pdo);
    }
    if ($route === '/auth/forgot-password' && $method === 'POST') {
        AuthController::forgotPassword($pdo);
    }
    if ($route === '/auth/reset-password' && $method === 'POST') {
        AuthController::resetPassword($pdo);
    }
    if ($route === '/auth/providers' && $method === 'GET') {
        GoogleAuthController::providers();
    }
    if ($route === '/auth/google/start' && $method === 'GET') {
        GoogleAuthController::start($pdo);
    }
    if ($route === '/auth/google/callback' && $method === 'GET') {
        GoogleAuthController::callback($pdo);
    }
    if ($route === '/profile/username-check' && $method === 'GET') {
        ProfileController::usernameCheck($pdo);
    }
    if (preg_match('#^/profile/@([a-zA-Z0-9_]{3,20})$#', $route, $m) && $method === 'GET') {
        $viewerId = !empty($_SESSION['user_id']) ? (string) $_SESSION['user_id'] : null;
        ProfileController::show($pdo, $viewerId, $m[1]);
    }
    if (preg_match('#^/shares/link/([a-fA-F0-9]{32,64})$#', $route, $m) && $method === 'GET') {
        ShareController::showByLink($pdo, $m[1]);
    }

    // Authenticated routes
    $userId = AuthMiddleware::requireUser($pdo);

    if ($route === '/auth/resend-verification' && $method === 'POST') {
        AuthController::resendVerification($pdo, $userId);
    }
    if ($route === '/profile/me' && $method === 'GET') {
        ProfileController::me($pdo, $userId);
    }
    if ($route === '/profile/me' && ($method === 'PUT' || $method === 'PATCH')) {
        ProfileController::updateMe($pdo, $userId);
    }
    if ($route === '/profile/avatar' && $method === 'POST') {
        ProfileController::uploadAvatar($pdo, $userId);
    }
    if ($route === '/profile/export' && $method === 'GET') {
        ProfileController::exportData($pdo, $userId);
    }
    if ($route === '/profile/delete-request' && $method === 'POST') {
        ProfileController::requestDelete($pdo, $userId);
    }
    if ($route === '/profile/delete-cancel' && $method === 'POST') {
        ProfileController::cancelDelete($pdo, $userId);
    }
    if ($route === '/recovery/summary' && $method === 'GET') {
        RecoveryController::summary($pdo, $userId);
    }
    if ($route === '/user/ui-state' && $method === 'GET') {
        RecoveryController::getUiState($pdo, $userId);
    }
    if ($route === '/user/ui-state' && $method === 'PUT') {
        RecoveryController::saveUiState($pdo, $userId);
    }
    if ($route === '/recovery/vault-codes' && $method === 'GET') {
        RecoveryController::listVaultCodes($pdo, $userId);
    }
    if ($route === '/recovery/vault-code' && $method === 'POST') {
        RecoveryController::storeVaultCode($pdo, $userId);
    }
    if ($route === '/devices' && $method === 'GET') {
        RecoveryController::listDevices($pdo, $userId);
    }
    if ($route === '/devices/revoke-other' && $method === 'POST') {
        RecoveryController::revokeOtherDevices($pdo, $userId);
    }
    if (preg_match('#^/devices/([a-zA-Z0-9_-]{4,36})$#', $route, $m) && $method === 'PATCH') {
        RecoveryController::renameDevice($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/devices/([a-zA-Z0-9_-]{4,36})$#', $route, $m) && $method === 'DELETE') {
        RecoveryController::revokeDevice($pdo, $userId, $m[1]);
    }
    if ($route === '/privacy' && $method === 'GET') {
        PrivacyController::show($pdo, $userId);
    }
    if ($route === '/privacy' && ($method === 'PUT' || $method === 'PATCH')) {
        PrivacyController::update($pdo, $userId);
    }
    if ($route === '/privacy/preview' && $method === 'GET') {
        PrivacyController::preview($pdo, $userId);
    }

    // Friends, Blocks, Mutes, Invites & Nudges
    if ($route === '/friends' && $method === 'GET') {
        FriendController::index($pdo, $userId);
    }
    if ($route === '/friends/search' && $method === 'GET') {
        FriendController::search($pdo, $userId);
    }
    if ($route === '/friends/suggestions' && $method === 'GET') {
        FriendController::suggestions($pdo, $userId);
    }
    if ($route === '/friends/request' && $method === 'POST') {
        FriendController::sendRequest($pdo, $userId);
    }
    if ($route === '/friends/invite-link' && $method === 'POST') {
        FriendController::createInvite($pdo, $userId);
    }
    if (preg_match('#^/friends/accept-invite/([a-fA-F0-9]{16,32})$#', $route, $m) && $method === 'POST') {
        FriendController::acceptInvite($pdo, $userId, $m[1]);
    }
    if ($route === '/friends/contact-hashes' && $method === 'POST') {
        FriendController::matchContactHashes($pdo, $userId);
    }
    if (preg_match('#^/friends/([0-9a-fA-F-]{36})/accept$#', $route, $m) && $method === 'POST') {
        FriendController::accept($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/friends/([0-9a-fA-F-]{36})/decline$#', $route, $m) && $method === 'POST') {
        FriendController::decline($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/friends/([0-9a-fA-F-]{36})/cancel$#', $route, $m) && $method === 'POST') {
        FriendController::cancel($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/friends/([0-9a-fA-F-]{36})/nudge$#', $route, $m) && $method === 'POST') {
        FriendController::nudge($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/friends/([0-9a-fA-F-]{36})/close-friend$#', $route, $m) && $method === 'POST') {
        FriendController::toggleCloseFriend($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/friends/([0-9a-fA-F-]{36})$#', $route, $m) && $method === 'DELETE') {
        FriendController::remove($pdo, $userId, $m[1]);
    }
    if ($route === '/blocks' && $method === 'POST') {
        FriendController::block($pdo, $userId);
    }
    if (preg_match('#^/blocks/([0-9a-fA-F-]{36})$#', $route, $m) && $method === 'DELETE') {
        FriendController::unblock($pdo, $userId, $m[1]);
    }
    if ($route === '/mutes' && $method === 'POST') {
        FriendController::mute($pdo, $userId);
    }
    if (preg_match('#^/mutes/([0-9a-fA-F-]{36})$#', $route, $m) && $method === 'DELETE') {
        FriendController::unmute($pdo, $userId, $m[1]);
    }

    // Notifications & Realtime SSE
    if ($route === '/notifications' && $method === 'GET') {
        NotificationController::index($pdo, $userId);
    }
    if ($route === '/notifications/read' && $method === 'POST') {
        NotificationController::markRead($pdo, $userId);
    }
    if ($route === '/notifications/preferences' && $method === 'PUT') {
        NotificationController::updatePreferences($pdo, $userId);
    }
    if ($route === '/events/stream' && $method === 'GET') {
        NotificationController::stream($pdo, $userId);
    }

    // Sharing & Collaboration
    if ($route === '/shares/with-me' && $method === 'GET') {
        ShareController::withMe($pdo, $userId);
    }
    if ($route === '/shares/by-me' && $method === 'GET') {
        ShareController::byMe($pdo, $userId);
    }
    if ($route === '/shares' && $method === 'POST') {
        ShareController::store($pdo, $userId);
    }
    if (preg_match('#^/shares/([0-9a-fA-F-]{36})$#', $route, $m)) {
        if ($method === 'PUT' || $method === 'PATCH') {
            ShareController::update($pdo, $userId, $m[1]);
        }
        if ($method === 'DELETE') {
            ShareController::revoke($pdo, $userId, $m[1]);
        }
    }
    if (preg_match('#^/shares/item/(note|task_list|board)/([0-9a-fA-F-]{36})$#', $route, $m) && $method === 'GET') {
        ShareController::showItem($pdo, $userId, $m[1], $m[2]);
    }
    if (preg_match('#^/shares/item/(note|task_list|board)/([0-9a-fA-F-]{36})/collab$#', $route, $m) && $method === 'PUT') {
        ShareController::collabSync($pdo, $userId, $m[1], $m[2]);
    }

    // Comments
    if (preg_match('#^/comments/(note|painting)/([0-9a-fA-F-]{36})$#', $route, $m)) {
        if ($method === 'GET') {
            CommentController::index($pdo, $userId, $m[1], $m[2]);
        }
        if ($method === 'POST') {
            CommentController::store($pdo, $userId, $m[1], $m[2]);
        }
    }
    if (preg_match('#^/comments/([0-9a-fA-F-]{36})$#', $route, $m)) {
        if ($method === 'PUT' || $method === 'PATCH') {
            CommentController::update($pdo, $userId, $m[1]);
        }
        if ($method === 'DELETE') {
            CommentController::destroy($pdo, $userId, $m[1]);
        }
    }

    // Consistency, Activity Feed, Shared Rituals & Challenges
    if (preg_match('#^/friends/([0-9a-fA-F-]{36})/consistency$#', $route, $m) && $method === 'GET') {
        ConsistencyController::friendConsistency($pdo, $userId, $m[1]);
    }
    if ($route === '/feed' && $method === 'GET') {
        ConsistencyController::feed($pdo, $userId);
    }
    if ($route === '/feed/cheer' && $method === 'POST') {
        ConsistencyController::cheer($pdo, $userId);
    }
    if (preg_match('#^/feed/([0-9a-fA-F-]{36})/hide$#', $route, $m) && $method === 'POST') {
        ConsistencyController::hideFeedItem($pdo, $userId, $m[1]);
    }
    if ($route === '/privacy/accountability' && $method === 'PUT') {
        ConsistencyController::setAccountabilityPartner($pdo, $userId);
    }
    if ($route === '/habits/shared' && $method === 'GET') {
        ChallengeController::listSharedHabits($pdo, $userId);
    }
    if ($route === '/habits/shared' && $method === 'POST') {
        ChallengeController::createSharedHabit($pdo, $userId);
    }
    if (preg_match('#^/habits/shared/([0-9a-fA-F-]{36})/log$#', $route, $m) && $method === 'POST') {
        ChallengeController::logSharedHabit($pdo, $userId, $m[1]);
    }
    if ($route === '/challenges' && $method === 'GET') {
        ChallengeController::listChallenges($pdo, $userId);
    }
    if ($route === '/challenges' && $method === 'POST') {
        ChallengeController::createChallenge($pdo, $userId);
    }
    if (preg_match('#^/challenges/([0-9a-fA-F-]{36})/join$#', $route, $m) && $method === 'POST') {
        ChallengeController::joinChallenge($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/challenges/([0-9a-fA-F-]{36})/leave$#', $route, $m) && $method === 'POST') {
        ChallengeController::leaveChallenge($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/challenges/([0-9a-fA-F-]{36})/progress$#', $route, $m) && $method === 'POST') {
        ChallengeController::logProgress($pdo, $userId, $m[1]);
    }

    // Points, Badges & Leaderboards
    if ($route === '/points/summary' && $method === 'GET') {
        PointsController::summary($pdo, $userId);
    }
    if ($route === '/points/ledger' && $method === 'GET') {
        PointsController::ledger($pdo, $userId);
    }
    if ($route === '/badges' && $method === 'GET') {
        PointsController::badges($pdo, $userId);
    }
    if ($route === '/leaderboard' && $method === 'GET') {
        PointsController::leaderboard($pdo, $userId);
    }

    // Painting Gallery, Likes, Collections, Follows & Analytics
    if ($route === '/gallery' && $method === 'GET') {
        GalleryController::feed($pdo, $userId);
    }
    if ($route === '/paintings' && $method === 'POST') {
        GalleryController::publish($pdo, $userId);
    }
    if (preg_match('#^/paintings/([0-9a-fA-F-]{36})$#', $route, $m) && $method === 'GET') {
        GalleryController::show($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/paintings/([0-9a-fA-F-]{36})/like$#', $route, $m)) {
        if ($method === 'POST') GalleryController::toggleLike($pdo, $userId, $m[1], true);
        if ($method === 'DELETE') GalleryController::toggleLike($pdo, $userId, $m[1], false);
    }
    if (preg_match('#^/paintings/([0-9a-fA-F-]{36})/save$#', $route, $m) && $method === 'POST') {
        GalleryController::saveToCollection($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/paintings/([0-9a-fA-F-]{36})/analytics$#', $route, $m) && $method === 'GET') {
        GalleryController::analytics($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/follows/([0-9a-fA-F-]{36})$#', $route, $m)) {
        if ($method === 'POST') GalleryController::follow($pdo, $userId, $m[1], true);
        if ($method === 'DELETE') GalleryController::follow($pdo, $userId, $m[1], false);
    }

    // Reports & Admin Moderation
    if ($route === '/reports' && $method === 'POST') {
        ReportController::store($pdo, $userId);
    }
    if ($uriPath === '/admin/api/queue' && $method === 'GET') {
        AdminController::queue($pdo, $userId);
    }
    if ($uriPath === '/admin/api/action' && $method === 'POST') {
        AdminController::action($pdo, $userId);
    }
    if ($uriPath === '/admin/api/audit' && $method === 'GET') {
        AdminController::audit($pdo, $userId);
    }
    if ($uriPath === '/admin/api/metrics' && $method === 'GET') {
        AdminController::metrics($pdo, $userId);
    }
    if ($uriPath === '/admin/api/notifications-stats' && $method === 'GET') {
        AdminController::notificationsStats($pdo, $userId);
    }
    if ($uriPath === '/admin/api/data-safety' && $method === 'GET') {
        AdminController::dataSafetyStats($pdo, $userId);
    }

    if ($route === '/auth/password' && $method === 'POST') {
        AuthController::changePassword($pdo, $userId);
    }
    if ($route === '/auth/account' && $method === 'DELETE') {
        AuthController::deleteAccount($pdo, $userId);
    }
    if ($route === '/auth/methods' && $method === 'GET') {
        GoogleAuthController::methods($pdo, $userId);
    }
    if ($route === '/auth/google/unlink' && $method === 'POST') {
        GoogleAuthController::unlinkGoogle($pdo, $userId);
    }
    if ($route === '/auth/set-password' && $method === 'POST') {
        GoogleAuthController::setPassword($pdo, $userId);
    }

    // Notes CRUD
    if ($route === '/notes' && $method === 'GET') {
        NoteController::index($pdo, $userId);
    }
    if ($route === '/notes' && $method === 'POST') {
        NoteController::store($pdo, $userId);
    }
    if (preg_match('#^/notes/([0-9a-fA-F-]{36})$#', $route, $m)) {
        $noteId = $m[1];
        if ($method === 'GET') {
            NoteController::show($pdo, $userId, $noteId);
        }
        if ($method === 'PUT' || $method === 'PATCH') {
            NoteController::update($pdo, $userId, $noteId);
        }
        if ($method === 'DELETE') {
            NoteController::destroy($pdo, $userId, $noteId);
        }
    }
    if (preg_match('#^/notes/([0-9a-fA-F-]{36})/restore$#', $route, $m) && $method === 'POST') {
        NoteController::restore($pdo, $userId, $m[1]);
    }

    // Sync
    if ($route === '/sync' && $method === 'POST') {
        SyncController::sync($pdo, $userId);
    }

    // Tasks
    if ($route === '/tasks' && $method === 'GET') {
        TaskController::index($pdo, $userId);
    }
    if ($route === '/tasks' && $method === 'POST') {
        TaskController::store($pdo, $userId);
    }
    if (preg_match('#^/tasks/([0-9a-fA-F-]{36})$#', $route, $m)) {
        if ($method === 'PUT' || $method === 'PATCH') {
            TaskController::update($pdo, $userId, $m[1]);
        }
        if ($method === 'DELETE') {
            TaskController::destroy($pdo, $userId, $m[1]);
        }
    }

    // Reminders
    if ($route === '/reminders' && $method === 'GET') {
        ReminderController::index($pdo, $userId);
    }
    if ($route === '/reminders' && $method === 'POST') {
        ReminderController::store($pdo, $userId);
    }
    if (preg_match('#^/reminders/([0-9a-fA-F-]{36})$#', $route, $m)) {
        if ($method === 'PUT' || $method === 'PATCH') {
            ReminderController::update($pdo, $userId, $m[1]);
        }
        if ($method === 'DELETE') {
            ReminderController::destroy($pdo, $userId, $m[1]);
        }
    }

    // Push Subscriptions & Health
    if ($route === '/push/vapid-key' && $method === 'GET') {
        PushController::vapidKey();
    }
    if ($route === '/push/subscribe' && $method === 'POST') {
        PushController::subscribe($pdo, $userId);
    }
    if ($route === '/push/unsubscribe' && ($method === 'POST' || $method === 'DELETE')) {
        PushController::unsubscribe($pdo, $userId);
    }
    if ($route === '/push/test' && $method === 'POST') {
        PushController::sendTest($pdo, $userId);
    }
    if ($route === '/push/health' && $method === 'GET') {
        PushController::health($pdo, $userId);
    }
    if ($route === '/notifications/missed' && $method === 'GET') {
        PushController::missed($pdo, $userId);
    }

    // Habits
    if ($route === '/habits' && $method === 'GET') {
        HabitController::index($pdo, $userId);
    }
    if ($route === '/habits' && $method === 'POST') {
        HabitController::store($pdo, $userId);
    }
    if (preg_match('#^/habits/([0-9a-fA-F-]{36})$#', $route, $m) && ($method === 'PUT' || $method === 'PATCH')) {
        HabitController::update($pdo, $userId, $m[1]);
    }
    if (preg_match('#^/habits/([0-9a-fA-F-]{36})/log$#', $route, $m) && $method === 'POST') {
        HabitController::log($pdo, $userId, $m[1]);
    }

    // Vaults (ciphertext-only metadata)
    if ($route === '/vaults' && $method === 'GET') {
        VaultController::index($pdo, $userId);
    }
    if ($route === '/vaults' && $method === 'POST') {
        VaultController::store($pdo, $userId);
    }
    if (preg_match('#^/vaults/([0-9a-fA-F-]{36})$#', $route, $m)) {
        if ($method === 'PUT' || $method === 'PATCH') {
            VaultController::update($pdo, $userId, $m[1]);
        }
        if ($method === 'DELETE') {
            VaultController::destroy($pdo, $userId, $m[1]);
        }
    }

    // Boards (Whiteboard)
    if ($route === '/boards' && $method === 'GET') {
        BoardController::index($pdo, $userId);
    }
    if ($route === '/boards' && $method === 'POST') {
        BoardController::store($pdo, $userId);
    }
    if (preg_match('#^/boards/([0-9a-fA-F-]{36})$#', $route, $m)) {
        if ($method === 'GET') {
            BoardController::show($pdo, $userId, $m[1]);
        }
        if ($method === 'PUT' || $method === 'PATCH') {
            BoardController::update($pdo, $userId, $m[1]);
        }
        if ($method === 'DELETE') {
            BoardController::destroy($pdo, $userId, $m[1]);
        }
    }

    // Social, Points & Shared Notes
    if ($route === '/social/overview' && $method === 'GET') {
        SocialController::overview($pdo, $userId);
    }
    if ($route === '/social/points' && $method === 'POST') {
        SocialController::awardPoints($pdo, $userId);
    }
    if ($route === '/social/friends' && $method === 'POST') {
        SocialController::addFriend($pdo, $userId);
    }
    if ($route === '/social/share' && $method === 'POST') {
        SocialController::shareNote($pdo, $userId);
    }

    jsonError('NOT_FOUND', 'Endpoint not found.', 404);
} catch (PDOException $e) {
    $msg = envValue('APP_DEBUG', 'false') === 'true' ? $e->getMessage() : 'Database error.';
    jsonError('DB_ERROR', $msg, 500);
} catch (Throwable $e) {
    $msg = envValue('APP_DEBUG', 'false') === 'true' ? $e->getMessage() : 'Internal server error.';
    jsonError('SERVER_ERROR', $msg, 500);
}
