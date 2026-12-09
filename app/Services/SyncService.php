<?php
declare(strict_types=1);

/**
 * Veilnote Sync Service
 * Handles Last-Write-Wins (LWW) by version, conflict reporting, sync_log, and 30-day trash purge.
 */
final class SyncService
{
    public static function processSync(PDO $pdo, string $userId, array $changes, ?string $since): array
    {
        $applied = [];
        $conflicts = [];

        $pdo->beginTransaction();
        try {
            foreach ($changes as $change) {
                if (!is_array($change)) {
                    continue;
                }
                $entityType = (string) ($change['entity_type'] ?? '');
                $action = (string) ($change['action'] ?? 'update');
                $payload = is_array($change['payload'] ?? null) ? $change['payload'] : [];
                $entityId = (string) ($change['entity_id'] ?? ($payload['id'] ?? ''));

                if ($entityId === '' || $entityType !== 'note') {
                    // Additional entity types (task, reminder, habit, vault) will be wired in Phases 3-5
                    continue;
                }

                $result = self::syncNote($pdo, $userId, $entityId, $action, $payload);
                if ($result['status'] === 'conflict') {
                    $conflicts[] = $result;
                } else {
                    $applied[] = $result;
                }
            }

            // Purge notes trashed > 30 days ago
            $purgeStmt = $pdo->prepare(
                'DELETE FROM notes WHERE user_id = :user_id AND deleted_at IS NOT NULL AND deleted_at < DATE_SUB(NOW(), INTERVAL 30 DAY)'
            );
            $purgeStmt->execute([':user_id' => $userId]);

            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }

        // Pull remote changes since cursor
        $remoteNotes = self::fetchRemoteNotes($pdo, $userId, $since);
        $serverTime = gmdate('Y-m-d H:i:s');

        return [
            'applied' => $applied,
            'conflicts' => $conflicts,
            'remote_changes' => [
                'notes' => $remoteNotes,
            ],
            'server_time' => $serverTime,
        ];
    }

    private static function syncNote(PDO $pdo, string $userId, string $noteId, string $action, array $payload): array
    {
        $existing = Note::findForUser($pdo, $userId, $noteId);
        $clientVersion = (int) ($payload['version'] ?? 1);

        if (!$existing) {
            if ($action === 'delete') {
                return ['status' => 'applied', 'entity_type' => 'note', 'entity_id' => $noteId, 'version' => $clientVersion];
            }
            $payload['id'] = $noteId;
            $created = Note::create($pdo, $userId, $payload);
            self::logSync($pdo, $userId, 'note', $noteId, 'create', (int) ($created['version'] ?? 1));
            return ['status' => 'applied', 'entity_type' => 'note', 'entity_id' => $noteId, 'record' => $created];
        }

        // LWW by version: if server version > client version, server wins and we report conflict
        if ($existing['version'] > $clientVersion) {
            return [
                'status' => 'conflict',
                'entity_type' => 'note',
                'entity_id' => $noteId,
                'winner' => $existing,
                'loser' => $payload,
            ];
        }

        if ($action === 'delete') {
            Note::softDelete($pdo, $userId, $noteId);
            $updated = Note::findForUser($pdo, $userId, $noteId);
            self::logSync($pdo, $userId, 'note', $noteId, 'delete', (int) ($updated['version'] ?? $existing['version'] + 1));
            return ['status' => 'applied', 'entity_type' => 'note', 'entity_id' => $noteId, 'record' => $updated];
        }

        $updated = Note::update($pdo, $userId, $noteId, $payload);
        $ver = (int) ($updated['version'] ?? $existing['version'] + 1);
        self::logSync($pdo, $userId, 'note', $noteId, 'update', $ver);
        return ['status' => 'applied', 'entity_type' => 'note', 'entity_id' => $noteId, 'record' => $updated];
    }

    private static function fetchRemoteNotes(PDO $pdo, string $userId, ?string $since): array
    {
        if ($since) {
            $stmt = $pdo->prepare(
                'SELECT id, user_id, vault_id, title, body, title_enc, body_enc, tags, pinned, color, archived,
                        created_at, updated_at, deleted_at, version
                 FROM notes
                 WHERE user_id = :user_id AND updated_at > :since
                 ORDER BY updated_at ASC'
            );
            $stmt->execute([':user_id' => $userId, ':since' => $since]);
        } else {
            $stmt = $pdo->prepare(
                'SELECT id, user_id, vault_id, title, body, title_enc, body_enc, tags, pinned, color, archived,
                        created_at, updated_at, deleted_at, version
                 FROM notes
                 WHERE user_id = :user_id
                 ORDER BY updated_at ASC'
            );
            $stmt->execute([':user_id' => $userId]);
        }

        $rows = $stmt->fetchAll();
        foreach ($rows as &$row) {
            $row['tags'] = $row['tags'] ? json_decode((string) $row['tags'], true) : [];
            $row['pinned'] = (int) $row['pinned'];
            $row['archived'] = (int) $row['archived'];
            $row['version'] = (int) $row['version'];
        }
        return $rows;
    }

    private static function logSync(PDO $pdo, string $userId, string $type, string $entityId, string $action, int $version): void
    {
        $stmt = $pdo->prepare(
            'INSERT INTO sync_log (user_id, entity_type, entity_id, action, version, synced_at)
             VALUES (:user_id, :type, :entity_id, :action, :version, NOW())'
        );
        $stmt->execute([
            ':user_id' => $userId,
            ':type' => $type,
            ':entity_id' => $entityId,
            ':action' => $action,
            ':version' => $version,
        ]);
    }
}
