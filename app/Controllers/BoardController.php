<?php
declare(strict_types=1);

final class BoardController
{
    public static function index(PDO $pdo, string $userId): void
    {
        jsonResponse(['ok' => true, 'boards' => Board::listByUser($pdo, $userId)]);
    }

    public static function show(PDO $pdo, string $userId, string $id): void
    {
        $board = Board::findForUser($pdo, $userId, $id);
        if (!$board) {
            jsonError('NOT_FOUND', 'Board not found.', 404);
        }
        jsonResponse(['ok' => true, 'board' => $board]);
    }

    public static function store(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $board = Board::upsert($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'board' => $board], 201);
    }

    public static function update(PDO $pdo, string $userId, string $id): void
    {
        $body = readJsonBody();
        $body['id'] = $id;
        $board = Board::upsert($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'board' => $board]);
    }

    public static function destroy(PDO $pdo, string $userId, string $id): void
    {
        if (!Board::softDelete($pdo, $userId, $id)) {
            jsonError('NOT_FOUND', 'Board not found.', 404);
        }
        jsonResponse(['ok' => true]);
    }
}
