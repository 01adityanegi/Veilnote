<?php
declare(strict_types=1);

/**
 * Veilnote Seed Script (zero emoji).
 * Populates a demo user with normal notes, tasks, and habits.
 */

if (php_sapi_name() !== 'cli' && !defined('VEILNOTE_SEED_INTERNAL')) {
    fwrite(STDERR, "Run via CLI or database/setup.php --seed\n");
    exit(1);
}

require_once __DIR__ . '/../app/Config/config.php';
require_once __DIR__ . '/../app/Config/database.php';

function seedDatabase(PDO $pdo): void
{
    $email = 'demo@veilnote.local';
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = :email LIMIT 1');
    $stmt->execute([':email' => $email]);
    $existing = $stmt->fetch();

    if ($existing) {
        echo "Demo user already exists ({$email}). Skipping seed.\n";
        return;
    }

    $userId = generateUuidV4();
    $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
    $hash = password_hash('VeilnoteDemo!2026', $algo);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO users (id, email, password_hash, created_at) VALUES (:id, :email, :hash, NOW())'
        );
        $stmt->execute([
            ':id' => $userId,
            ':email' => $email,
            ':hash' => $hash,
        ]);

        $notes = [
            [
                'id' => generateUuidV4(),
                'title' => 'Morning Pages & Reading List',
                'body' => '<p>Quiet twenty minutes before checking messages. Keep the focus on deep work and slow reading.</p><ul><li>The Design of Everyday Things — Chapter 4</li><li>Designing Data-Intensive Applications — Replication notes</li><li>Walk without headphones at 5:30 PM</li></ul>',
                'tags' => json_encode(['journal', 'reading']),
                'pinned' => 1,
                'color' => 'sage',
            ],
            [
                'id' => generateUuidV4(),
                'title' => 'Weekend Groceries',
                'body' => '<p>Local market list for Saturday morning.</p>',
                'tags' => json_encode(['errands']),
                'pinned' => 0,
                'color' => 'amber',
            ],
            [
                'id' => generateUuidV4(),
                'title' => 'Studio Desk Setup Notes',
                'body' => '<p>Measure desk depth before ordering the monitor arm. Keep cables routed behind the birch tray.</p><blockquote>Simplicity is about subtracting the obvious and adding the meaningful.</blockquote>',
                'tags' => json_encode(['workspace']),
                'pinned' => 0,
                'color' => 'mist',
            ],
        ];

        $insertNote = $pdo->prepare(
            'INSERT INTO notes (id, user_id, vault_id, title, body, tags, pinned, color, archived, created_at, updated_at, version)
             VALUES (:id, :user_id, NULL, :title, :body, :tags, :pinned, :color, 0, NOW(), NOW(), 1)'
        );

        foreach ($notes as $note) {
            $insertNote->execute([
                ':id' => $note['id'],
                ':user_id' => $userId,
                ':title' => $note['title'],
                ':body' => $note['body'],
                ':tags' => $note['tags'],
                ':pinned' => $note['pinned'],
                ':color' => $note['color'],
            ]);
        }

        // Tasks inside Weekend Groceries note
        $groceryNoteId = $notes[1]['id'];
        $tasks = [
            ['text' => 'Sourdough loaf from corner bakery', 'done' => 1, 'priority' => 'medium', 'order' => 0],
            ['text' => 'Fresh basil, tomatoes, and olive oil', 'done' => 0, 'priority' => 'medium', 'order' => 1],
            ['text' => 'Whole bean coffee (light roast)', 'done' => 0, 'priority' => 'high', 'order' => 2],
        ];
        $insertTask = $pdo->prepare(
            'INSERT INTO tasks (id, user_id, note_id, text, done, done_at, sort_order, priority, created_at, updated_at, version)
             VALUES (:id, :user_id, :note_id, :text, :done, :done_at, :sort_order, :priority, NOW(), NOW(), 1)'
        );
        foreach ($tasks as $t) {
            $insertTask->execute([
                ':id' => generateUuidV4(),
                ':user_id' => $userId,
                ':note_id' => $groceryNoteId,
                ':text' => $t['text'],
                ':done' => $t['done'],
                ':done_at' => $t['done'] ? date('Y-m-d H:i:s') : null,
                ':sort_order' => $t['order'],
                ':priority' => $t['priority'],
            ]);
        }

        // Sample habits
        $insertHabit = $pdo->prepare(
            'INSERT INTO habits (id, user_id, name, description, color, icon, frequency_type, frequency_config, target_count, start_date, freeze_allowance, created_at, updated_at, version)
             VALUES (:id, :user_id, :name, :description, :color, :icon, :freq, :config, :target, CURDATE(), 2, NOW(), NOW(), 1)'
        );
        $insertHabit->execute([
            ':id' => generateUuidV4(),
            ':user_id' => $userId,
            ':name' => 'Hydration',
            ':description' => 'Eight glasses of water across the day',
            ':color' => 'mist',
            ':icon' => 'droplet',
            ':freq' => 'daily',
            ':config' => json_encode(['days' => [0, 1, 2, 3, 4, 5, 6]]),
            ':target' => 8,
        ]);
        $insertHabit->execute([
            ':id' => generateUuidV4(),
            ':user_id' => $userId,
            ':name' => 'Evening Walk',
            ':description' => 'Twenty minutes outdoors after work',
            ':color' => 'sage',
            ':icon' => 'footprints',
            ':freq' => 'weekdays',
            ':config' => json_encode(['days' => [1, 2, 3, 4, 5]]),
            ':target' => 1,
        ]);

        $pdo->commit();
        echo "Seeded demo user ({$email} / VeilnoteDemo!2026) with 3 notes, 3 tasks, and 2 habits.\n";
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

if (php_sapi_name() === 'cli' && !defined('VEILNOTE_SEED_INTERNAL')) {
    $pdo = Database::getConnection();
    seedDatabase($pdo);
}
