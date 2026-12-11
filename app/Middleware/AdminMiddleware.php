<?php
declare(strict_types=1);

/**
 * Admin & Moderator Role Guard for /admin/api/*
 */
final class AdminMiddleware
{
    public static function requireAdmin(PDO $pdo, string $userId): array
    {
        $prof = UserProfile::findByUserId($pdo, $userId);
        if (!$prof || !in_array($prof['role'] ?? 'user', ['moderator', 'admin'], true)) {
            jsonError('FORBIDDEN', 'Moderator or admin role required.', 403);
        }
        return $prof;
    }
}
