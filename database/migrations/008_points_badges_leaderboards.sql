-- Migration 008: Append-Only Points Ledger, Badges, Level Thresholds & Weekly Stats
-- Charset: utf8mb4, Collation: utf8mb4_unicode_ci

CREATE TABLE IF NOT EXISTS `points_ledger` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `action` VARCHAR(48) NOT NULL,
  `points` INT NOT NULL,
  `reference_type` VARCHAR(32) NULL DEFAULT NULL,
  `reference_id` CHAR(36) NULL DEFAULT NULL,
  `idempotency_key` VARCHAR(96) NOT NULL,
  `client_ts` DATETIME NULL DEFAULT NULL,
  `clock_skew_sec` INT NOT NULL DEFAULT 0,
  `flagged_review` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_points_idempotency` (`idempotency_key`),
  KEY `idx_points_user_action_time` (`user_id`, `action`, `created_at`),
  CONSTRAINT `fk_ledger_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `badges` (
  `slug` VARCHAR(48) NOT NULL,
  `name` VARCHAR(64) NOT NULL,
  `description` VARCHAR(160) NOT NULL,
  `category` VARCHAR(32) NOT NULL,
  `rarity` ENUM('common', 'uncommon', 'rare', 'epic') NOT NULL DEFAULT 'common',
  `threshold` INT UNSIGNED NOT NULL DEFAULT 1,
  `svg_key` VARCHAR(32) NOT NULL DEFAULT 'award',
  PRIMARY KEY (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_badges` (
  `user_id` CHAR(36) NOT NULL,
  `badge_slug` VARCHAR(48) NOT NULL,
  `progress` INT UNSIGNED NOT NULL DEFAULT 0,
  `unlocked_at` DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (`user_id`, `badge_slug`),
  CONSTRAINT `fk_ub_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ub_badge` FOREIGN KEY (`badge_slug`) REFERENCES `badges` (`slug`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `weekly_stats` (
  `user_id` CHAR(36) NOT NULL,
  `week_start` DATE NOT NULL,
  `points` INT UNSIGNED NOT NULL DEFAULT 0,
  `tasks_completed` INT UNSIGNED NOT NULL DEFAULT 0,
  `habits_completed` INT UNSIGNED NOT NULL DEFAULT 0,
  `consistency_pct` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `week_start`),
  KEY `idx_weekly_week_pts` (`week_start`, `points`),
  CONSTRAINT `fk_ws_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
