<?php
declare(strict_types=1);

/**
 * Veilnote Two-User Social Demo Seed
 * Usage: php database/seed_social_demo.php
 */

if (php_sapi_name() !== 'cli') {
    fwrite(STDERR, "Run from CLI only.\n");
    exit(1);
}

require_once __DIR__ . '/../app/Config/config.php';
require_once __DIR__ . '/../app/Config/database.php';

$pdo = Database::getConnection();
$passHash = password_hash('VeilnoteDemo!2026', defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT);

$meeraId = generateUuidV4();
$rohanId = generateUuidV4();

$pdo->prepare('INSERT IGNORE INTO users (id, email, password_hash, created_at) VALUES (:id, :e, :h, DATE_SUB(NOW(), INTERVAL 3 DAY))')
    ->execute([':id' => $meeraId, ':e' => 'qa_meera@veilnote.local', ':h' => $passHash]);
$pdo->prepare('INSERT IGNORE INTO users (id, email, password_hash, created_at) VALUES (:id, :e, :h, DATE_SUB(NOW(), INTERVAL 3 DAY))')
    ->execute([':id' => $rohanId, ':e' => 'qa_rohan@veilnote.local', ':h' => $passHash]);

$pdo->prepare(
    "INSERT IGNORE INTO user_profiles (user_id, username, username_lower, display_name, bio, privacy_mode, email_verified_at, level, total_points, best_streak)
     VALUES (:uid, :u, :ul, :d, :b, 'friends', NOW(), 2, 145, 7)"
)->execute([':uid' => $meeraId, ':u' => 'qa_meera', ':ul' => 'qa_meera', ':d' => 'Meera', ':b' => 'Morning walks and ink sketches.']);

$pdo->prepare(
    "INSERT IGNORE INTO user_profiles (user_id, username, username_lower, display_name, bio, privacy_mode, email_verified_at, level, total_points, best_streak)
     VALUES (:uid, :u, :ul, :d, :b, 'friends', NOW(), 1, 80, 4)"
)->execute([':uid' => $rohanId, ':u' => 'qa_rohan', ':ul' => 'qa_rohan', ':d' => 'Rohan', ':b' => 'Reading and daily checklists.']);

$pdo->prepare('INSERT IGNORE INTO privacy_settings (user_id, streak_visibility, habit_visibility, ring_visibility, activity_visibility) VALUES (:uid, "friends", "friends", "friends", "friends")')
    ->execute([':uid' => $meeraId]);
$pdo->prepare('INSERT IGNORE INTO privacy_settings (user_id, streak_visibility, habit_visibility, ring_visibility, activity_visibility) VALUES (:uid, "friends", "friends", "friends", "friends")')
    ->execute([':uid' => $rohanId]);

// Accepted mutual friendship
$pdo->prepare("INSERT IGNORE INTO friendships (id, user_id, friend_id, status, requested_by, accepted_at) VALUES (:id, :u, :f, 'accepted', :u2, NOW())")
    ->execute([':id' => generateUuidV4(), ':u' => $meeraId, ':f' => $rohanId, ':u2' => $meeraId]);
$pdo->prepare("INSERT IGNORE INTO friendships (id, user_id, friend_id, status, requested_by, accepted_at) VALUES (:id, :u, :f, 'accepted', :u2, NOW())")
    ->execute([':id' => generateUuidV4(), ':u' => $rohanId, ':f' => $meeraId, ':u2' => $meeraId]);

// Shared note
$noteId = generateUuidV4();
$pdo->prepare('INSERT IGNORE INTO notes (id, user_id, title, body) VALUES (:id, :uid, :t, :b)')
    ->execute([':id' => $noteId, ':uid' => $meeraId, ':t' => 'Weekend Reading List', ':b' => '1. Designing Calm Systems\n2. Sketches in Ink']);
$pdo->prepare("INSERT IGNORE INTO share_grants (id, item_type, item_id, owner_id, grantee_id, permission) VALUES (:id, 'note', :nid, :oid, :gid, 'comment')")
    ->execute([':id' => generateUuidV4(), ':nid' => $noteId, ':oid' => $meeraId, ':gid' => $rohanId]);

echo "Seeded qa_meera@veilnote.local and qa_rohan@veilnote.local (password: VeilnoteDemo!2026).\n";
