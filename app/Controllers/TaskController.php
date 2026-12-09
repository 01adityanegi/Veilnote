<?php
declare(strict_types=1);

final class TaskController
{
    public static function index(PDO $pdo, string $userId): void
    {
        jsonResponse(['ok' => true, 'tasks' => Task::listByUser($pdo, $userId)]);
    }

    public static function store(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        if (empty($body['note_id'])) {
            jsonError('VALIDATION_ERROR', 'note_id is required.', 422);
        }
        $task = Task::upsert($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'task' => $task], 201);
    }

    public static function update(PDO $pdo, string $userId, string $taskId): void
    {
        $body = readJsonBody();
        $body['id'] = $taskId;
        $task = Task::upsert($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'task' => $task]);
    }

    public static function destroy(PDO $pdo, string $userId, string $taskId): void
    {
        if (!Task::softDelete($pdo, $userId, $taskId)) {
            jsonError('NOT_FOUND', 'Task not found.', 404);
        }
        jsonResponse(['ok' => true]);
    }
}
