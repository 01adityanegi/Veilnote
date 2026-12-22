-- Migration 013: Data Safety, Audit Logging, Synced User State & Monitoring Alerts
-- STRICTLY ADDITIVE: Zero DROP, TRUNCATE, RENAME, or destructive ALTERs.

CREATE TABLE IF NOT EXISTS `notes_audit` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `note_id` CHAR(36) NOT NULL,
  `action` VARCHAR(32) NOT NULL,
  `actor` VARCHAR(64) NOT NULL DEFAULT 'api',
  `old_deleted_at` DATETIME NULL DEFAULT NULL,
  `new_deleted_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_notes_audit_user` (`user_id`, `created_at`),
  KEY `idx_notes_audit_note` (`note_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `data_loss_alerts` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NULL DEFAULT NULL,
  `alert_type` VARCHAR(64) NOT NULL,
  `prev_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `curr_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `prev_checksum` CHAR(64) NULL DEFAULT NULL,
  `curr_checksum` CHAR(64) NULL DEFAULT NULL,
  `details` TEXT NULL,
  `resolved_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_dla_created` (`created_at`),
  KEY `idx_dla_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_settings_sync` (
  `user_id` CHAR(36) NOT NULL,
  `onboarding_completed` TINYINT(1) NOT NULL DEFAULT 0,
  `intro_seen` TINYINT(1) NOT NULL DEFAULT 0,
  `last_tab` VARCHAR(32) NOT NULL DEFAULT 'notes',
  `last_note_id` CHAR(36) NULL DEFAULT NULL,
  `last_scroll_y` INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_uss_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `trash_purge_runs` (
  `id` CHAR(36) NOT NULL,
  `dry_run` TINYINT(1) NOT NULL DEFAULT 0,
  `users_checked` INT UNSIGNED NOT NULL DEFAULT 0,
  `rows_purged` INT UNSIGNED NOT NULL DEFAULT 0,
  `aborted` TINYINT(1) NOT NULL DEFAULT 0,
  `abort_reason` VARCHAR(255) NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_tpr_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
