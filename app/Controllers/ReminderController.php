<?php
declare(strict_types=1);

final class ReminderController
{
    public static function index(PDO $pdo, string $userId): void
    {
        jsonResponse(['ok' => true, 'reminders' => Reminder::listByUser($pdo, $userId)]);
    }

    public static function store(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        if (empty($body['remind_at'])) {
            jsonError('VALIDATION_ERROR', 'remind_at is required.', 422);
        }
        $reminder = Reminder::upsert($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'reminder' => $reminder], 201);
    }

    public static function update(PDO $pdo, string $userId, string $id): void
    {
        $body = readJsonBody();
        $body['id'] = $id;
        $reminder = Reminder::upsert($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'reminder' => $reminder]);
    }

    public static function destroy(PDO $pdo, string $userId, string $id): void
    {
        if (!Reminder::deleteForUser($pdo, $userId, $id)) {
            jsonError('NOT_FOUND', 'Reminder not found.', 404);
        }
        jsonResponse(['ok' => true]);
    }
}
