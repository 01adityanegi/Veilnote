<?php
declare(strict_types=1);

final class HabitController
{
    public static function index(PDO $pdo, string $userId): void
    {
        jsonResponse(['ok' => true, 'habits' => Habit::listByUser($pdo, $userId)]);
    }

    public static function store(PDO $pdo, string $userId): void
    {
        $body = readJsonBody();
        $habit = Habit::upsert($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'habit' => $habit], 201);
    }

    public static function update(PDO $pdo, string $userId, string $id): void
    {
        $body = readJsonBody();
        $body['id'] = $id;
        $habit = Habit::upsert($pdo, $userId, $body);
        jsonResponse(['ok' => true, 'habit' => $habit]);
    }

    public static function log(PDO $pdo, string $userId, string $id): void
    {
        $body = readJsonBody();
        $log = Habit::logDay($pdo, $userId, $id, $body);
        jsonResponse(['ok' => true, 'log' => $log]);
    }
}
