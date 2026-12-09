<?php
declare(strict_types=1);

final class NoteController
{
    public static function index(PDO $pdo, string $userId): void
    {
        $archived = ($_GET['archived'] ?? '0') === '1';
        $deleted = ($_GET['deleted'] ?? '0') === '1';
        $notes = Note::listByUser($pdo, $userId, $archived, $deleted);
        jsonResponse(['ok' => true, 'notes' => $notes]);
    }

    public static function show(PDO $pdo, string $userId, string $noteId): void
    {
        $note = Note::findForUser($pdo, $userId, $noteId);
        if (!$note) {
            jsonError('NOT_FOUND', 'Note not found.', 404);
        }
        jsonResponse(['ok' => true, 'note' => $note]);
    }

    public static function store(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $note = Note::create($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'note' => $note], 201);
    }

    public static function update(PDO $pdo, string $userId, string $noteId): void
    {
        $body = readJsonBody();
        $note = Note::update($pdo, $userId, $noteId, $body);
        if (!$note) {
            jsonError('NOT_FOUND', 'Note not found.', 404);
        }
        jsonResponse(['ok' => true, 'note' => $note]);
    }

    public static function destroy(PDO $pdo, string $userId, string $noteId): void
    {
        $permanent = ($_GET['permanent'] ?? '0') === '1';
        $ok = $permanent
            ? Note::purge($pdo, $userId, $noteId)
            : Note::softDelete($pdo, $userId, $noteId);

        if (!$ok) {
            jsonError('NOT_FOUND', 'Note not found.', 404);
        }
        jsonResponse(['ok' => true]);
    }

    public static function restore(PDO $pdo, string $userId, string $noteId): void
    {
        if (!Note::restore($pdo, $userId, $noteId)) {
            jsonError('NOT_FOUND', 'Note not found in trash.', 404);
        }
        $note = Note::findForUser($pdo, $userId, $noteId);
        jsonResponse(['ok' => true, 'note' => $note]);
    }
}
