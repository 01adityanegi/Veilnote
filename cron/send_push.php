<?php
declare(strict_types=1);

/**
 * CLI Cron Job: Dispatch due Web Push reminders
 * Recommended schedule: * * * * * php /path/to/cron/send_push.php
 */

if (php_sapi_name() !== 'cli') {
    fwrite(STDERR, "CLI only.\n");
    exit(1);
}

require_once __DIR__ . '/../app/Config/config.php';
require_once __DIR__ . '/../app/Config/database.php';
require_once __DIR__ . '/../app/Services/PushService.php';

try {
    $pdo = Database::getConnection();
    $count = PushService::dispatchDueReminders($pdo);
    echo "Dispatched {$count} due reminder(s).\n";
} catch (Throwable $e) {
    fwrite(STDERR, 'Push cron error: ' . $e->getMessage() . "\n");
    exit(1);
}
