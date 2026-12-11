<?php
declare(strict_types=1);

/**
 * Veilnote Moderation & Username Policy Configuration
 */
return [
    'reserved_usernames' => [
        'admin', 'administrator', 'veilnote', 'support', 'help', 'moderator',
        'mod', 'staff', 'system', 'root', 'null', 'undefined', 'api', 'auth',
        'settings', 'profile', 'profiles', 'friends', 'gallery', 'social',
        'notes', 'tasks', 'habits', 'rituals', 'board', 'vault', 'security',
        'privacy', 'terms', 'legal', 'about', 'official', 'me', 'you', 'all',
    ],
    // Substring/word blocklist (English + transliterated Hindi) for usernames, bios, and comments
    'blocked_words' => [
        'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'slut', 'whore',
        'nigger', 'faggot', 'retard', 'chutiya', 'madarchod', 'bhenchod',
        'bhosdike', 'harami', 'kamina', 'randi', 'gandu', 'lund', 'chut',
    ],
];
