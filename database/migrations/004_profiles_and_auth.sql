-- Migration 004: User Profiles, Email Verification, Password Reset, and Granular Privacy Settings
-- Charset: utf8mb4, Collation: utf8mb4_unicode_ci

CREATE TABLE IF NOT EXISTS `user_profiles` (
  `user_id` CHAR(36) NOT NULL,
  `username` VARCHAR(20) NOT NULL,
  `username_lower` VARCHAR(20) NOT NULL,
  `display_name` VARCHAR(60) NOT NULL,
  `avatar_path` VARCHAR(255) NULL DEFAULT NULL,
  `bio` VARCHAR(160) NOT NULL DEFAULT '',
  `privacy_mode` ENUM('private', 'friends', 'public') NOT NULL DEFAULT 'friends',
  `age_band` ENUM('13_17', '18_plus') NOT NULL DEFAULT '18_plus',
  `is_minor_restricted` TINYINT(1) NOT NULL DEFAULT 0,
  `email_verified_at` DATETIME NULL DEFAULT NULL,
  `role` ENUM('user', 'moderator', 'admin') NOT NULL DEFAULT 'user',
  `level` INT UNSIGNED NOT NULL DEFAULT 1,
  `total_points` INT UNSIGNED NOT NULL DEFAULT 0,
  `best_streak` INT UNSIGNED NOT NULL DEFAULT 0,
  `deletion_requested_at` DATETIME NULL DEFAULT NULL,
  `deletion_scheduled_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `uq_profiles_username` (`username`),
  UNIQUE KEY `uq_profiles_username_lower` (`username_lower`),
  KEY `idx_profiles_privacy` (`privacy_mode`),
  CONSTRAINT `fk_profiles_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `email_tokens` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `type` ENUM('verify_email', 'reset_password') NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_email_token_hash` (`token_hash`),
  KEY `idx_email_tokens_user` (`user_id`, `type`),
  CONSTRAINT `fk_email_tokens_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `privacy_settings` (
  `user_id` CHAR(36) NOT NULL,
  `streak_visibility` ENUM('nobody', 'close_friends', 'friends') NOT NULL DEFAULT 'nobody',
  `habit_visibility` ENUM('nobody', 'close_friends', 'friends') NOT NULL DEFAULT 'nobody',
  `ring_visibility` ENUM('nobody', 'close_friends', 'friends') NOT NULL DEFAULT 'nobody',
  `task_count_visibility` ENUM('nobody', 'close_friends', 'friends') NOT NULL DEFAULT 'nobody',
  `activity_visibility` ENUM('nobody', 'close_friends', 'friends') NOT NULL DEFAULT 'nobody',
  `show_online_status` TINYINT(1) NOT NULL DEFAULT 0,
  `hide_from_leaderboards` TINYINT(1) NOT NULL DEFAULT 0,
  `disable_gamification` TINYINT(1) NOT NULL DEFAULT 0,
  `allow_nudges` TINYINT(1) NOT NULL DEFAULT 1,
  `accountability_partner_id` CHAR(36) NULL DEFAULT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_privacy_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
