<?php
declare(strict_types=1);

/**
 * Veilnote NotificationComposer
 * Builds localized (en, hi), word-boundary truncated notifications (title <= 45, body <= 120).
 * Enforces strict Vault Neutral Rule and Lock-Screen Privacy mode.
 * Zero emoji.
 */
final class NotificationComposer
{
    public const TITLE_MAX = 45;
    public const BODY_MAX = 120;

    public static function truncateWords(string $text, int $maxLen): string
    {
        $clean = trim((string) preg_replace('/\s+/u', ' ', $text));
        if (mb_strlen($clean, 'UTF-8') <= $maxLen) {
            return $clean;
        }
        $slice = mb_substr($clean, 0, max(1, $maxLen - 3), 'UTF-8');
        $lastSpace = mb_strrpos($slice, ' ', 0, 'UTF-8');
        if ($lastSpace !== false && $lastSpace > (int) ($maxLen * 0.4)) {
            $slice = mb_substr($slice, 0, $lastSpace, 'UTF-8');
        }
        return rtrim($slice, " .,;:-") . '...';
    }

    public static function formatTime(DateTimeInterface $dt, string $timezone, string $timeFormat = '12h'): string
    {
        try {
            $tz = new DateTimeZone($timezone ?: 'UTC');
        } catch (Throwable) {
            $tz = new DateTimeZone('UTC');
        }
        $local = (clone $dt)->setTimezone($tz);
        return $timeFormat === '24h' ? $local->format('H:i') : $local->format('g:i A');
    }

    public static function compose(array $ctx): array
    {
        $lang = ($ctx['language'] ?? 'en') === 'hi' ? 'hi' : 'en';
        $isVault = !empty($ctx['vault_id']) || !empty($ctx['is_vault']);
        $hideContent = !empty($ctx['lock_screen_privacy']);

        if ($isVault || $hideContent) {
            return [
                'title' => $lang === 'hi' ? 'रिमाइंडर' : 'Reminder',
                'body' => $lang === 'hi'
                    ? 'Veilnote में आपका एक रिमाइंडर है। देखने के लिए ऐप खोलें।'
                    : 'You have a reminder in Veilnote. Open the app to view it.',
                'is_vault' => $isVault,
            ];
        }

        $kind = (string) ($ctx['kind'] ?? 'reminder_custom');
        $name = trim((string) ($ctx['title'] ?? $ctx['name'] ?? ''));
        $message = trim((string) ($ctx['message'] ?? ''));
        $streak = (int) ($ctx['streak'] ?? 0);
        $count = (int) ($ctx['count'] ?? 0);
        $actor = trim((string) ($ctx['actor'] ?? 'Someone'));
        $timeStr = (string) ($ctx['time_str'] ?? '');
        $relDay = (string) ($ctx['rel_day'] ?? 'today'); // today | tomorrow | yesterday

        if ($lang === 'hi') {
            [$rawTitle, $rawBody] = self::composeHi($kind, $name, $message, $streak, $count, $actor, $timeStr, $relDay);
        } else {
            [$rawTitle, $rawBody] = self::composeEn($kind, $name, $message, $streak, $count, $actor, $timeStr, $relDay);
        }

        return [
            'title' => self::truncateWords($rawTitle, self::TITLE_MAX),
            'body' => self::truncateWords($rawBody, self::BODY_MAX),
            'is_vault' => false,
        ];
    }

    private static function composeEn(
        string $kind,
        string $name,
        string $message,
        int $streak,
        int $count,
        string $actor,
        string $timeStr,
        string $relDay
    ): array {
        return match ($kind) {
            'reminder_note' => [
                $name !== '' ? "Reminder: {$name}" : 'Reminder',
                $timeStr !== '' ? "Due {$relDay} at {$timeStr}. Tap to open your note." : 'Tap to open your note.',
            ],
            'reminder_custom' => [
                'Reminder',
                $message !== '' ? $message : 'You have a scheduled reminder.',
            ],
            'task_due' => [
                'Task due now',
                $name !== '' ? $name : 'Open Veilnote to view your task.',
            ],
            'task_overdue' => [
                'Task overdue',
                $name !== '' ? "{$name} was due {$relDay}." : 'You have an overdue task.',
            ],
            'habit' => [
                $name !== '' ? "Time for {$name}" : 'Time for your ritual',
                $streak > 0 ? "You are on a {$streak} day streak. Keep it going." : 'Log today to build your streak.',
            ],
            'streak_risk' => [
                "Your {$streak} day streak ends tonight",
                $name !== '' ? "Log {$name} before midnight to keep it." : 'Log your ritual before midnight to keep it.',
            ],
            'milestone' => [
                "{$streak} day streak",
                $name !== '' ? "You completed {$name} for {$streak} days in a row." : "You reached a {$streak} day streak.",
            ],
            'missed_summary' => [
                "You missed {$count} reminders",
                'Tap to review and reschedule.',
            ],
            'friend_request' => [
                "{$actor} sent you a friend request",
                'Tap to view.',
            ],
            'shared_item' => [
                "{$actor} shared a note with you",
                'Tap to open.',
            ],
            'challenge' => [
                $name !== '' ? "Challenge: {$name}" : 'Challenge update',
                $message !== '' ? $message : 'Tap to check your progress.',
            ],
            'badge' => [
                'Badge unlocked',
                $name !== '' ? "You earned {$name}." : 'Tap to view your new badge.',
            ],
            default => [
                'Veilnote',
                $message !== '' ? $message : 'You have a new update.',
            ],
        };
    }

    private static function composeHi(
        string $kind,
        string $name,
        string $message,
        int $streak,
        int $count,
        string $actor,
        string $timeStr,
        string $relDay
    ): array {
        $dayMap = ['today' => 'आज', 'tomorrow' => 'कल', 'yesterday' => 'कल'];
        $dayHi = $dayMap[$relDay] ?? 'आज';

        return match ($kind) {
            'reminder_note' => [
                $name !== '' ? "रिमाइंडर: {$name}" : 'रिमाइंडर',
                $timeStr !== '' ? "{$dayHi} {$timeStr} पर देय। नोट खोलने के लिए टैप करें।" : 'अपना नोट खोलने के लिए टैप करें।',
            ],
            'reminder_custom' => [
                'रिमाइंडर',
                $message !== '' ? $message : 'आपका एक निर्धारित रिमाइंडर है।',
            ],
            'task_due' => [
                'कार्य अभी देय है',
                $name !== '' ? $name : 'अपना कार्य देखने के लिए Veilnote खोलें।',
            ],
            'task_overdue' => [
                'कार्य समय से पीछे है',
                $name !== '' ? "{$name} {$dayHi} देय था।" : 'आपका एक कार्य लंबित है।',
            ],
            'habit' => [
                $name !== '' ? "{$name} का समय" : 'आपकी दिनचर्या का समय',
                $streak > 0 ? "आपकी {$streak} दिन की स्ट्रीक चल रही है। जारी रखें।" : 'अपनी स्ट्रीक शुरू करने के लिए आज लॉग करें।',
            ],
            'streak_risk' => [
                "आपकी {$streak} दिन की स्ट्रीक आज रात समाप्त होगी",
                $name !== '' ? "इसे बनाए रखने के लिए मध्यरात्रि से पहले {$name} लॉग करें।" : 'मध्यरात्रि से पहले लॉग करें।',
            ],
            'milestone' => [
                "{$streak} दिन की स्ट्रीक",
                $name !== '' ? "आपने लगातार {$streak} दिनों तक {$name} पूरा किया।" : "आपने {$streak} दिन की स्ट्रीक पूरी की।",
            ],
            'missed_summary' => [
                "आपके {$count} रिमाइंडर छूट गए",
                'समीक्षा और पुनर्निर्धारण के लिए टैप करें।',
            ],
            'friend_request' => [
                "{$actor} ने आपको फ्रेंड रिक्वेस्ट भेजी है",
                'देखने के लिए टैप करें।',
            ],
            'shared_item' => [
                "{$actor} ने आपके साथ एक नोट साझा किया",
                'खोलने के लिए टैप करें।',
            ],
            default => [
                'Veilnote',
                $message !== '' ? $message : 'आपके लिए एक नया अपडेट है।',
            ],
        };
    }
}
