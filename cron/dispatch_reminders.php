<?php
declare(strict_types=1);

/**
 * CLI Cron Job: Dispatch due Web Push reminders atomically.
 * Recommended schedule: * * * * * php /path/to/cron/dispatch_reminders.php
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
    $count = PushService::dispatchDueReminders($pdo, 100);
    echo "Dispatched {$count} due occurrence(s).\n";
} catch (Throwable $e) {
    fwrite(STDERR, 'Dispatch error: ' . $e->getMessage() . "\n");
    exit(1);
}
