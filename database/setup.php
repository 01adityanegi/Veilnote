<?php
declare(strict_types=1);

/**
 * Veilnote One-Command Database Setup
 * Usage: php database/setup.php [--seed]
 */

if (php_sapi_name() !== 'cli') {
    fwrite(STDERR, "This script must be run from the command line.\n");
    exit(1);
}

require_once __DIR__ . '/../app/Config/config.php';

$host = envValue('DB_HOST', '127.0.0.1');
$port = envValue('DB_PORT', '3306');
$dbName = envValue('DB_NAME', 'veilnote');
$user = envValue('DB_USER', 'root');
$pass = envValue('DB_PASS', '');

try {
    $dsnNoDb = "mysql:host={$host};port={$port};charset=utf8mb4";
    $pdo = new PDO($dsnNoDb, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    $safeDb = preg_replace('/[^a-zA-Z0-9_]/', '', $dbName);
    $pdo->exec("CREATE DATABASE IF NOT EXISTS `{$safeDb}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE `{$safeDb}`");

    $schemaSql = file_get_contents(__DIR__ . '/schema.sql');
    if ($schemaSql === false) {
        throw new RuntimeException('Unable to read database/schema.sql');
    }

    // Split statements safely on semicolon + newline
    $statements = array_filter(
        array_map('trim', preg_split('/;\s*[\r\n]+/', $schemaSql)),
        static fn(string $s): bool => $s !== '' && !str_starts_with($s, '--')
    );

    foreach ($statements as $sql) {
        $pdo->exec($sql);
    }

    // Apply incremental migrations (002..010+) in order
    $migFiles = glob(__DIR__ . '/migrations/*.sql') ?: [];
    sort($migFiles);
    foreach ($migFiles as $migFile) {
        if (str_ends_with($migFile, '001_initial.sql')) {
            continue;
        }
        $migSql = file_get_contents($migFile);
        if ($migSql === false) {
            continue;
        }
        $migStmts = array_filter(
            array_map('trim', preg_split('/;\s*[\r\n]+/', $migSql)),
            static fn(string $s): bool => $s !== '' && !str_starts_with($s, '--')
        );
        foreach ($migStmts as $sql) {
            $pdo->exec($sql);
        }
    }

    echo "Database '{$safeDb}' initialized and migrated successfully.\n";

    if (in_array('--seed', $argv, true)) {
        define('VEILNOTE_SEED_INTERNAL', true);
        require_once __DIR__ . '/seed.php';
        seedDatabase($pdo);
    }
} catch (Throwable $e) {
    fwrite(STDERR, 'Setup failed: ' . $e->getMessage() . "\n");
    exit(1);
}
