-- Migration 007: Habit Visibility, Activity Feed, Cheers, Shared Rituals & Challenges
-- Charset: utf8mb4, Collation: utf8mb4_unicode_ci

ALTER TABLE `habits`
  ADD COLUMN IF NOT EXISTS `visible_to_friends` TINYINT(1) NOT NULL DEFAULT 0 AFTER `archived`;

CREATE TABLE IF NOT EXISTS `activity_feed_items` (
  `id` CHAR(36) NOT NULL,
  `actor_id` CHAR(36) NOT NULL,
  `event_type` ENUM('streak_milestone', 'weekly_tasks', 'painting_published', 'challenge_finished') NOT NULL,
  `summary_text` VARCHAR(240) NOT NULL,
  `meta` JSON NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_feed_actor_time` (`actor_id`, `created_at`),
  CONSTRAINT `fk_feed_actor` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `feed_hidden_items` (
  `user_id` CHAR(36) NOT NULL,
  `feed_item_id` CHAR(36) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `feed_item_id`),
  CONSTRAINT `fk_fhi_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_fhi_item` FOREIGN KEY (`feed_item_id`) REFERENCES `activity_feed_items` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `streak_cheers` (
  `id` CHAR(36) NOT NULL,
  `sender_id` CHAR(36) NOT NULL,
  `recipient_id` CHAR(36) NOT NULL,
  `feed_item_id` CHAR(36) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cheer_once` (`sender_id`, `feed_item_id`),
  CONSTRAINT `fk_cheer_sender` FOREIGN KEY (`sender_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cheer_recipient` FOREIGN KEY (`recipient_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shared_habits` (
  `id` CHAR(36) NOT NULL,
  `creator_id` CHAR(36) NOT NULL,
  `title` VARCHAR(120) NOT NULL,
  `quorum_pct` TINYINT UNSIGNED NOT NULL DEFAULT 100,
  `reminder_time` CHAR(5) NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_sh_creator` FOREIGN KEY (`creator_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shared_habit_members` (
  `shared_habit_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `joined_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`shared_habit_id`, `user_id`),
  CONSTRAINT `fk_shm_habit` FOREIGN KEY (`shared_habit_id`) REFERENCES `shared_habits` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_shm_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shared_habit_logs` (
  `shared_habit_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `log_date` DATE NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`shared_habit_id`, `user_id`, `log_date`),
  CONSTRAINT `fk_shl_habit` FOREIGN KEY (`shared_habit_id`) REFERENCES `shared_habits` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_shl_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `challenges` (
  `id` CHAR(36) NOT NULL,
  `creator_id` CHAR(36) NOT NULL,
  `title` VARCHAR(120) NOT NULL,
  `duration_days` ENUM('7', '14', '30') NOT NULL DEFAULT '7',
  `starts_on` DATE NOT NULL,
  `ends_on` DATE NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_chal_creator` FOREIGN KEY (`creator_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `challenge_members` (
  `challenge_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `days_completed` INT UNSIGNED NOT NULL DEFAULT 0,
  `finished_at` DATETIME NULL DEFAULT NULL,
  `joined_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`challenge_id`, `user_id`),
  CONSTRAINT `fk_cm_chal` FOREIGN KEY (`challenge_id`) REFERENCES `challenges` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cm_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `challenge_progress` (
  `challenge_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `log_date` DATE NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`challenge_id`, `user_id`, `log_date`),
  CONSTRAINT `fk_cp_chal` FOREIGN KEY (`challenge_id`) REFERENCES `challenges` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cp_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
