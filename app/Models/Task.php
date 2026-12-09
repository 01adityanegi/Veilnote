<?php
declare(strict_types=1);

final class Task
{
    public static function listByUser(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare(
            'SELECT id, user_id, note_id, parent_task_id, text, text_enc, done, done_at, sort_order,
                    due_at, priority, created_at, updated_at, deleted_at, version
             FROM tasks
             WHERE user_id = :user_id AND deleted_at IS NULL
             ORDER BY sort_order ASC, created_at ASC'
        );
        $stmt->execute([':user_id' => $userId]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['done'] = (int) $r['done'];
            $r['sort_order'] = (int) $r['sort_order'];
            $r['version'] = (int) $r['version'];
        }
        return $rows;
    }

    public static function findForUser(PDO $pdo, string $userId, string $taskId): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, user_id, note_id, parent_task_id, text, text_enc, done, done_at, sort_order,
                    due_at, priority, created_at, updated_at, deleted_at, version
             FROM tasks WHERE id = :id AND user_id = :user_id LIMIT 1'
        );
        $stmt->execute([':id' => $taskId, ':user_id' => $userId]);
        $row = $stmt->fetch();
        if (!$row) return null;
        $row['done'] = (int) $row['done'];
        $row['sort_order'] = (int) $row['sort_order'];
        $row['version'] = (int) $row['version'];
        return $row;
    }

    public static function upsert(PDO $pdo, string $userId, array $data): array
    {
        $id = !empty($data['id']) ? (string) $data['id'] : generateUuidV4();
        $existing = self::findForUser($pdo, $userId, $id);
        $priority = in_array($data['priority'] ?? 'medium', ['low', 'medium', 'high'], true)
            ? $data['priority']
            : 'medium';

        if (!$existing) {
            $stmt = $pdo->prepare(
                'INSERT INTO tasks
                    (id, user_id, note_id, parent_task_id, text, text_enc, done, done_at, sort_order, due_at, priority, created_at, updated_at, version)
                 VALUES
                    (:id, :user_id, :note_id, :parent_id, :text, :text_enc, :done, :done_at, :sort_order, :due_at, :priority, NOW(), NOW(), 1)'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $userId,
                ':note_id' => $data['note_id'],
                ':parent_id' => $data['parent_task_id'] ?? null,
                ':text' => $data['text'] ?? null,
                ':text_enc' => $data['text_enc'] ?? null,
                ':done' => !empty($data['done']) ? 1 : 0,
                ':done_at' => !empty($data['done']) ? ($data['done_at'] ?? gmdate('Y-m-d H:i:s')) : null,
                ':sort_order' => (int) ($data['sort_order'] ?? 0),
                ':due_at' => $data['due_at'] ?? null,
                ':priority' => $priority,
            ]);
        } else {
            $stmt = $pdo->prepare(
                'UPDATE tasks
                 SET parent_task_id = :parent_id,
                     text = :text,
                     text_enc = :text_enc,
                     done = :done,
                     done_at = :done_at,
                     sort_order = :sort_order,
                     due_at = :due_at,
                     priority = :priority,
                     deleted_at = :deleted_at,
                     version = version + 1,
                     updated_at = NOW()
                 WHERE id = :id AND user_id = :user_id'
            );
            $stmt->execute([
                ':id' => $id,
                ':user_id' => $userId,
                ':parent_id' => array_key_exists('parent_task_id', $data) ? $data['parent_task_id'] : $existing['parent_task_id'],
                ':text' => array_key_exists('text', $data) ? $data['text'] : $existing['text'],
                ':text_enc' => array_key_exists('text_enc', $data) ? $data['text_enc'] : $existing['text_enc'],
                ':done' => array_key_exists('done', $data) ? (!empty($data['done']) ? 1 : 0) : $existing['done'],
                ':done_at' => array_key_exists('done_at', $data) ? $data['done_at'] : $existing['done_at'],
                ':sort_order' => array_key_exists('sort_order', $data) ? (int) $data['sort_order'] : $existing['sort_order'],
                ':due_at' => array_key_exists('due_at', $data) ? $data['due_at'] : $existing['due_at'],
                ':priority' => $priority,
                ':deleted_at' => array_key_exists('deleted_at', $data) ? $data['deleted_at'] : $existing['deleted_at'],
            ]);
        }

        return self::findForUser($pdo, $userId, $id) ?? [];
    }

    public static function softDelete(PDO $pdo, string $userId, string $taskId): bool
    {
        $stmt = $pdo->prepare(
            'UPDATE tasks SET deleted_at = NOW(), version = version + 1, updated_at = NOW()
             WHERE id = :id AND user_id = :user_id AND deleted_at IS NULL'
        );
        $stmt->execute([':id' => $taskId, ':user_id' => $userId]);
        return $stmt->rowCount() > 0;
    }
}
