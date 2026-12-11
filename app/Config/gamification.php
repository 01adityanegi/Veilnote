<?php
declare(strict_types=1);

/**
 * Veilnote Configurable Gamification Rules, Caps, Levels & 30+ Badges (Zero Emoji)
 */
return [
    'points' => [
        'task_complete' => 5,
        'task_daily_cap' => 10,
        'task_min_age_seconds' => 60,

        'habit_complete' => 10,
        'habit_daily_cap' => 5,
        'all_habits_today' => 20,

        'daily_streak_per_day' => 2,
        'daily_streak_cap' => 30,

        'streak_milestones' => [
            7 => 50,
            14 => 100,
            30 => 250,
            60 => 500,
            100 => 1000,
            365 => 5000,
        ],

        'friend_added' => 25,
        'friend_weekly_cap' => 10,
        'friend_min_account_age_hours' => 24,

        'painting_publish' => 15,
        'painting_publish_daily_cap' => 1,

        'painting_like_received' => 1,
        'painting_like_daily_cap' => 20,

        'challenge_finish' => 100,

        'first_avatar' => 15,
        'first_note' => 10,
        'first_habit' => 10,
        'first_share' => 15,
    ],

    'levels' => [
        ['level' => 1, 'name' => 'Seed', 'min_points' => 0, 'svg_key' => 'circle-dot'],
        ['level' => 2, 'name' => 'Sprout', 'min_points' => 100, 'svg_key' => 'sprout'],
        ['level' => 3, 'name' => 'Grove', 'min_points' => 282, 'svg_key' => 'leaf'],
        ['level' => 4, 'name' => 'Canopy', 'min_points' => 519, 'svg_key' => 'sun'],
        ['level' => 5, 'name' => 'Summit', 'min_points' => 800, 'svg_key' => 'mountain'],
        ['level' => 6, 'name' => 'Horizon', 'min_points' => 1118, 'svg_key' => 'compass'],
        ['level' => 7, 'name' => 'Constellation', 'min_points' => 1469, 'svg_key' => 'sparkles'],
    ],

    'badges' => [
        ['slug' => 'streak_3', 'name' => 'Threefold', 'description' => 'Reach a 3-day ritual streak', 'category' => 'streak', 'rarity' => 'common', 'threshold' => 3, 'svg_key' => 'flame'],
        ['slug' => 'streak_7', 'name' => 'Week Weaver', 'description' => 'Reach a 7-day ritual streak', 'category' => 'streak', 'rarity' => 'common', 'threshold' => 7, 'svg_key' => 'flame'],
        ['slug' => 'streak_14', 'name' => 'Fortnight Calm', 'description' => 'Reach a 14-day ritual streak', 'category' => 'streak', 'rarity' => 'uncommon', 'threshold' => 14, 'svg_key' => 'flame'],
        ['slug' => 'streak_30', 'name' => 'Moon Cycle', 'description' => 'Reach a 30-day ritual streak', 'category' => 'streak', 'rarity' => 'rare', 'threshold' => 30, 'svg_key' => 'moon'],
        ['slug' => 'streak_60', 'name' => 'Steady Anchor', 'description' => 'Reach a 60-day ritual streak', 'category' => 'streak', 'rarity' => 'rare', 'threshold' => 60, 'svg_key' => 'shield'],
        ['slug' => 'streak_100', 'name' => 'Centurion', 'description' => 'Reach a 100-day ritual streak', 'category' => 'streak', 'rarity' => 'epic', 'threshold' => 100, 'svg_key' => 'award'],
        ['slug' => 'streak_365', 'name' => 'Solar Year', 'description' => 'Reach a 365-day ritual streak', 'category' => 'streak', 'rarity' => 'epic', 'threshold' => 365, 'svg_key' => 'sun'],
        ['slug' => 'first_friend', 'name' => 'Kindred', 'description' => 'Connect with your first friend', 'category' => 'social', 'rarity' => 'common', 'threshold' => 1, 'svg_key' => 'users'],
        ['slug' => 'five_friends', 'name' => 'Small Circle', 'description' => 'Connect with 5 friends', 'category' => 'social', 'rarity' => 'common', 'threshold' => 5, 'svg_key' => 'users'],
        ['slug' => 'ten_friends', 'name' => 'Gathering', 'description' => 'Connect with 10 friends', 'category' => 'social', 'rarity' => 'uncommon', 'threshold' => 10, 'svg_key' => 'users'],
        ['slug' => 'twenty_five_friends', 'name' => 'Commons', 'description' => 'Connect with 25 friends', 'category' => 'social', 'rarity' => 'rare', 'threshold' => 25, 'svg_key' => 'users'],
        ['slug' => 'first_note', 'name' => 'First Page', 'description' => 'Create your first note', 'category' => 'notes', 'rarity' => 'common', 'threshold' => 1, 'svg_key' => 'file-text'],
        ['slug' => 'first_share', 'name' => 'Open Margin', 'description' => 'Share a note or board with a friend', 'category' => 'social', 'rarity' => 'common', 'threshold' => 1, 'svg_key' => 'share-2'],
        ['slug' => 'helpful_commenter_5', 'name' => 'Thoughtful Reader', 'description' => 'Leave 5 comments on shared work', 'category' => 'social', 'rarity' => 'common', 'threshold' => 5, 'svg_key' => 'message-circle'],
        ['slug' => 'helpful_commenter_25', 'name' => 'Salon Voice', 'description' => 'Leave 25 comments on shared work', 'category' => 'social', 'rarity' => 'uncommon', 'threshold' => 25, 'svg_key' => 'message-circle'],
        ['slug' => 'tasks_10', 'name' => 'Clear Desk', 'description' => 'Complete 10 tasks', 'category' => 'tasks', 'rarity' => 'common', 'threshold' => 10, 'svg_key' => 'check-square'],
        ['slug' => 'tasks_50', 'name' => 'Momentum', 'description' => 'Complete 50 tasks', 'category' => 'tasks', 'rarity' => 'uncommon', 'threshold' => 50, 'svg_key' => 'check-square'],
        ['slug' => 'tasks_200', 'name' => 'Quiet Craft', 'description' => 'Complete 200 tasks', 'category' => 'tasks', 'rarity' => 'rare', 'threshold' => 200, 'svg_key' => 'check-check'],
        ['slug' => 'habits_25', 'name' => 'Cadence', 'description' => 'Log 25 habit completions', 'category' => 'habits', 'rarity' => 'common', 'threshold' => 25, 'svg_key' => 'repeat'],
        ['slug' => 'habits_100', 'name' => 'Rhythm', 'description' => 'Log 100 habit completions', 'category' => 'habits', 'rarity' => 'uncommon', 'threshold' => 100, 'svg_key' => 'repeat'],
        ['slug' => 'perfect_week', 'name' => 'Perfect Week', 'description' => 'Complete all daily rituals for 7 days', 'category' => 'habits', 'rarity' => 'rare', 'threshold' => 7, 'svg_key' => 'calendar'],
        ['slug' => 'early_bird', 'name' => 'Early Bird', 'description' => 'Complete a ritual before 7:00 AM', 'category' => 'habits', 'rarity' => 'uncommon', 'threshold' => 1, 'svg_key' => 'sun'],
        ['slug' => 'night_owl', 'name' => 'Night Owl', 'description' => 'Complete a ritual after 10:00 PM', 'category' => 'habits', 'rarity' => 'uncommon', 'threshold' => 1, 'svg_key' => 'moon'],
        ['slug' => 'first_painting', 'name' => 'First Canvas', 'description' => 'Publish your first painting', 'category' => 'gallery', 'rarity' => 'common', 'threshold' => 1, 'svg_key' => 'palette'],
        ['slug' => 'five_paintings', 'name' => 'Studio Series', 'description' => 'Publish 5 paintings', 'category' => 'gallery', 'rarity' => 'uncommon', 'threshold' => 5, 'svg_key' => 'palette'],
        ['slug' => 'likes_10', 'name' => 'Warm Reception', 'description' => 'Receive 10 likes on a painting', 'category' => 'gallery', 'rarity' => 'common', 'threshold' => 10, 'svg_key' => 'heart'],
        ['slug' => 'likes_50', 'name' => 'Gallery Favorite', 'description' => 'Receive 50 likes on a painting', 'category' => 'gallery', 'rarity' => 'rare', 'threshold' => 50, 'svg_key' => 'heart'],
        ['slug' => 'challenge_1', 'name' => 'Finisher', 'description' => 'Complete a friend challenge', 'category' => 'challenges', 'rarity' => 'uncommon', 'threshold' => 1, 'svg_key' => 'award'],
        ['slug' => 'challenge_5', 'name' => 'Endurance', 'description' => 'Complete 5 friend challenges', 'category' => 'challenges', 'rarity' => 'rare', 'threshold' => 5, 'svg_key' => 'award'],
        ['slug' => 'cheer_5', 'name' => 'Encourager', 'description' => 'Send 5 milestone cheers to friends', 'category' => 'social', 'rarity' => 'common', 'threshold' => 5, 'svg_key' => 'sparkles'],
        ['slug' => 'pts_1000', 'name' => 'Thousandfold', 'description' => 'Earn 1,000 total points', 'category' => 'points', 'rarity' => 'rare', 'threshold' => 1000, 'svg_key' => 'sparkles'],
    ],
];
