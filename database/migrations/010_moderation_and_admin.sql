-- Migration 010: Reports, Moderation Actions, NSFW Scores, Audit Log & Rate Limits
-- Charset: utf8mb4, Collation: utf8mb4_unicode_ci

CREATE TABLE IF NOT EXISTS `reports` (
  `id` CHAR(36) NOT NULL,
  `reporter_id` CHAR(36) NOT NULL,
  `target_type` ENUM('painting', 'comment', 'profile', 'shared_note', 'feed_item') NOT NULL,
  `target_id` CHAR(36) NOT NULL,
  `reason` ENUM('spam', 'harassment', 'nsfw', 'hate', 'impersonation', 'other') NOT NULL,
  `details` VARCHAR(500) NOT NULL DEFAULT '',
  `status` ENUM('open', 'reviewing', 'resolved', 'dismissed') NOT NULL DEFAULT 'open',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_reports_status_time` (`status`, `created_at`),
  KEY `idx_reports_reporter` (`reporter_id`),
  CONSTRAINT `fk_rep_reporter` FOREIGN KEY (`reporter_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `moderation_actions` (
  `id` CHAR(36) NOT NULL,
  `admin_id` CHAR(36) NOT NULL,
  `target_user_id` CHAR(36) NOT NULL,
  `action_type` ENUM('warn', 'shadow_limit', 'suspend', 'takedown', 'restore', 'dismiss_report') NOT NULL,
  `reason` VARCHAR(500) NOT NULL,
  `expires_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_mod_target` (`target_user_id`, `created_at`),
  CONSTRAINT `fk_mod_admin` FOREIGN KEY (`admin_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_mod_target` FOREIGN KEY (`target_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `nsfw_scores` (
  `painting_id` CHAR(36) NOT NULL,
  `score` DECIMAL(4, 3) NOT NULL DEFAULT 0.000,
  `provider` VARCHAR(32) NOT NULL DEFAULT 'local',
  `verdict` ENUM('pass', 'review', 'block') NOT NULL DEFAULT 'pass',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`painting_id`),
  CONSTRAINT `fk_nsfw_painting` FOREIGN KEY (`painting_id`) REFERENCES `paintings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `audit_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_id` CHAR(36) NOT NULL,
  `action` VARCHAR(64) NOT NULL,
  `target_type` VARCHAR(32) NOT NULL,
  `target_id` CHAR(36) NOT NULL,
  `meta` JSON NULL DEFAULT NULL,
  `ip_address` VARCHAR(45) NOT NULL DEFAULT '',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_time` (`created_at`),
  KEY `idx_audit_actor` (`actor_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `phash_blocklist` (
  `phash` CHAR(16) NOT NULL,
  `reason` VARCHAR(120) NOT NULL DEFAULT 'blocked',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`phash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `social_rate_limits` (
  `user_id` CHAR(36) NOT NULL,
  `action` VARCHAR(32) NOT NULL,
  `window_start` DATETIME NOT NULL,
  `hit_count` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`user_id`, `action`, `window_start`),
  CONSTRAINT `fk_srl_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
