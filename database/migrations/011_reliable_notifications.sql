-- Migration 011: Reliable Closed-App Notifications & Delivery Tracking
-- Charset: utf8mb4, prepared statements, covering indexes, foreign keys.

ALTER TABLE `push_subscriptions`
  ADD COLUMN IF NOT EXISTS `platform` ENUM('ios', 'android', 'desktop', 'unknown') NOT NULL DEFAULT 'unknown' AFTER `keys_json`,
  ADD COLUMN IF NOT EXISTS `ua_family` VARCHAR(64) NOT NULL DEFAULT '' AFTER `platform`,
  ADD COLUMN IF NOT EXISTS `active` TINYINT(1) NOT NULL DEFAULT 1 AFTER `ua_family`,
  ADD COLUMN IF NOT EXISTS `last_success_at` DATETIME NULL DEFAULT NULL AFTER `active`,
  ADD COLUMN IF NOT EXISTS `last_error` VARCHAR(255) NULL DEFAULT NULL AFTER `last_success_at`,
  ADD COLUMN IF NOT EXISTS `last_seen_at` DATETIME NULL DEFAULT CURRENT_TIMESTAMP AFTER `last_error`,
  ADD COLUMN IF NOT EXISTS `device_prefs` JSON NULL DEFAULT NULL AFTER `last_seen_at`;

CREATE INDEX `idx_push_user_active` ON `push_subscriptions` (`user_id`, `active`);

CREATE TABLE IF NOT EXISTS `reminder_occurrences` (
  `id` CHAR(36) NOT NULL,
  `reminder_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `fire_at_utc` DATETIME NOT NULL,
  `status` ENUM('scheduled', 'claimed', 'sent', 'delivered', 'opened', 'done', 'snoozed', 'missed', 'failed', 'cancelled') NOT NULL DEFAULT 'scheduled',
  `attempt_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `next_attempt_at` DATETIME NULL DEFAULT NULL,
  `claimed_by` VARCHAR(64) NULL DEFAULT NULL,
  `claimed_at` DATETIME NULL DEFAULT NULL,
  `sent_at` DATETIME NULL DEFAULT NULL,
  `delivered_at` DATETIME NULL DEFAULT NULL,
  `opened_at` DATETIME NULL DEFAULT NULL,
  `occurrence_key` VARCHAR(96) NOT NULL,
  `neutral_message_enc` TEXT NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_occurrence_key` (`occurrence_key`),
  KEY `idx_occ_due` (`status`, `fire_at_utc`, `next_attempt_at`),
  KEY `idx_occ_user_status` (`user_id`, `status`, `fire_at_utc`),
  CONSTRAINT `fk_occ_reminder` FOREIGN KEY (`reminder_id`) REFERENCES `reminders` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_occ_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notification_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `occurrence_id` CHAR(36) NULL DEFAULT NULL,
  `user_id` CHAR(36) NOT NULL,
  `subscription_id` CHAR(36) NULL DEFAULT NULL,
  `event_type` VARCHAR(32) NOT NULL,
  `http_status` SMALLINT UNSIGNED NULL DEFAULT NULL,
  `latency_ms` INT UNSIGNED NULL DEFAULT NULL,
  `error_code` VARCHAR(64) NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_nlog_created` (`created_at`),
  KEY `idx_nlog_user` (`user_id`, `created_at`),
  KEY `idx_nlog_occ` (`occurrence_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `notification_preferences`
  ADD COLUMN IF NOT EXISTS `bypass_dnd` TINYINT(1) NOT NULL DEFAULT 0 AFTER `quiet_enabled`,
  ADD COLUMN IF NOT EXISTS `lock_screen_privacy` TINYINT(1) NOT NULL DEFAULT 0 AFTER `bypass_dnd`,
  ADD COLUMN IF NOT EXISTS `language` VARCHAR(8) NOT NULL DEFAULT 'en' AFTER `lock_screen_privacy`,
  ADD COLUMN IF NOT EXISTS `time_format` ENUM('12h', '24h') NOT NULL DEFAULT '12h' AFTER `language`,
  ADD COLUMN IF NOT EXISTS `sound_id` VARCHAR(32) NOT NULL DEFAULT 'chime' AFTER `time_format`,
  ADD COLUMN IF NOT EXISTS `default_snooze_min` SMALLINT UNSIGNED NOT NULL DEFAULT 10 AFTER `sound_id`,
  ADD COLUMN IF NOT EXISTS `haptics_enabled` TINYINT(1) NOT NULL DEFAULT 1 AFTER `default_snooze_min`,
  ADD COLUMN IF NOT EXISTS `reduce_motion` TINYINT(1) NULL DEFAULT NULL AFTER `haptics_enabled`,
  ADD COLUMN IF NOT EXISTS `reduce_transparency` TINYINT(1) NULL DEFAULT NULL AFTER `reduce_motion`;

CREATE TABLE IF NOT EXISTS `action_tokens` (
  `token_hash` CHAR(64) NOT NULL,
  `occurrence_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`token_hash`),
  KEY `idx_act_occ` (`occurrence_id`),
  KEY `idx_act_exp` (`expires_at`),
  CONSTRAINT `fk_act_occ` FOREIGN KEY (`occurrence_id`) REFERENCES `reminder_occurrences` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_act_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `dead_letter_pushes` (
  `id` CHAR(36) NOT NULL,
  `occurrence_id` CHAR(36) NOT NULL,
  `subscription_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `http_status` SMALLINT UNSIGNED NULL DEFAULT NULL,
  `error_code` VARCHAR(64) NOT NULL,
  `attempts` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_dlq_created` (`created_at`),
  CONSTRAINT `fk_dlq_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
