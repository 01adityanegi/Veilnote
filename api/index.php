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
require_once __DIR__ . '/../app/Models/User.php';
require_once __DIR__ . '/../app/Models/Note.php';
require_once __DIR__ . '/../app/Models/Task.php';
require_once __DIR__ . '/../app/Models/Reminder.php';
require_once __DIR__ . '/../app/Models/Habit.php';
require_once __DIR__ . '/../app/Models/Vault.php';
require_once __DIR__ . '/../app/Models/Board.php';
require_once __DIR__ . '/../app/Services/SyncService.php';
require_once __DIR__ . '/../app/Services/PushService.php';
require_once __DIR__ . '/../app/Controllers/AuthController.php';
require_once __DIR__ . '/../app/Controllers/NoteController.php';
require_once __DIR__ . '/../app/Controllers/TaskController.php';
require_once __DIR__ . '/../app/Controllers/ReminderController.php';
require_once __DIR__ . '/../app/Controllers/HabitController.php';
require_once __DIR__ . '/../app/Controllers/VaultController.php';
require_once __DIR__ . '/../app/Controllers/BoardController.php';
require_once __DIR__ . '/../app/Controllers/SocialController.php';
require_once __DIR__ . '/../app/Controllers/PushController.php';
require_once __DIR__ . '/../app/Controllers/SyncController.php';

setSecurityHeaders(true);
startSecureSession();

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$route = preg_replace('#^/api#', '', $uriPath);
$route = '/' . trim((string) $route, '/');

try {
    $pdo = Database::getConnection();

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

    // Authenticated routes
    $userId = AuthMiddleware::requireUser($pdo);

    if ($route === '/auth/password' && $method === 'POST') {
        AuthController::changePassword($pdo, $userId);
    }
    if ($route === '/auth/account' && $method === 'DELETE') {
        AuthController::deleteAccount($pdo, $userId);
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

    // Push Subscriptions
    if ($route === '/push/vapid-key' && $method === 'GET') {
        PushController::vapidKey();
    }
    if ($route === '/push/subscribe' && $method === 'POST') {
        PushController::subscribe($pdo, $userId);
    }
    if ($route === '/push/unsubscribe' && $method === 'POST') {
        PushController::unsubscribe($pdo, $userId);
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
