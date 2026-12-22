-- Veilnote Database Schema (MySQL 8.0+ / MariaDB 10.6+)
-- Charset: utf8mb4, Collation: utf8mb4_unicode_ci

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `users` (
  `id` CHAR(36) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_login_at` DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vaults` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `name_enc` TEXT NOT NULL,
  `keyword_salt` VARCHAR(64) NOT NULL,
  `keyword_verifier` TEXT NOT NULL,
  `kdf_params` JSON NOT NULL,
  `is_decoy` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_vaults_user` (`user_id`),
  CONSTRAINT `fk_vaults_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notes` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `vault_id` CHAR(36) NULL DEFAULT NULL,
  `title` VARCHAR(500) NULL DEFAULT NULL,
  `body` LONGTEXT NULL DEFAULT NULL,
  `title_enc` TEXT NULL DEFAULT NULL,
  `body_enc` LONGTEXT NULL DEFAULT NULL,
  `tags` JSON NULL DEFAULT NULL,
  `pinned` TINYINT(1) NOT NULL DEFAULT 0,
  `color` VARCHAR(32) NULL DEFAULT NULL,
  `archived` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at` DATETIME NULL DEFAULT NULL,
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `idx_notes_user_updated` (`user_id`, `updated_at`),
  KEY `idx_notes_user_deleted` (`user_id`, `deleted_at`),
  KEY `idx_notes_vault` (`vault_id`),
  CONSTRAINT `fk_notes_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notes_vault` FOREIGN KEY (`vault_id`) REFERENCES `vaults` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `note_attachments` (
  `id` CHAR(36) NOT NULL,
  `note_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `vault_id` CHAR(36) NULL DEFAULT NULL,
  `mime_type` VARCHAR(64) NOT NULL,
  `data_blob` MEDIUMTEXT NULL DEFAULT NULL,
  `data_enc` MEDIUMTEXT NULL DEFAULT NULL,
  `size_bytes` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `idx_attach_note` (`note_id`),
  KEY `idx_attach_user` (`user_id`),
  CONSTRAINT `fk_attach_note` FOREIGN KEY (`note_id`) REFERENCES `notes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_attach_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tasks` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `note_id` CHAR(36) NOT NULL,
  `parent_task_id` CHAR(36) NULL DEFAULT NULL,
  `text` TEXT NULL DEFAULT NULL,
  `text_enc` TEXT NULL DEFAULT NULL,
  `done` TINYINT(1) NOT NULL DEFAULT 0,
  `done_at` DATETIME NULL DEFAULT NULL,
  `sort_order` INT NOT NULL DEFAULT 0,
  `due_at` DATETIME NULL DEFAULT NULL,
  `priority` ENUM('low', 'medium', 'high') NOT NULL DEFAULT 'medium',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at` DATETIME NULL DEFAULT NULL,
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `idx_tasks_note_order` (`note_id`, `sort_order`),
  KEY `idx_tasks_user_due` (`user_id`, `due_at`),
  KEY `idx_tasks_parent` (`parent_task_id`),
  CONSTRAINT `fk_tasks_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tasks_note` FOREIGN KEY (`note_id`) REFERENCES `notes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_tasks_parent` FOREIGN KEY (`parent_task_id`) REFERENCES `tasks` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reminders` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `vault_id` CHAR(36) NULL DEFAULT NULL,
  `target_type` ENUM('note', 'task', 'habit') NOT NULL,
  `target_id` CHAR(36) NOT NULL,
  `remind_at` DATETIME NOT NULL,
  `timezone` VARCHAR(64) NOT NULL DEFAULT 'UTC',
  `repeat_rule` VARCHAR(128) NOT NULL DEFAULT 'none',
  `sound_id` VARCHAR(32) NOT NULL DEFAULT 'chime',
  `vibrate` TINYINT(1) NOT NULL DEFAULT 1,
  `message` VARCHAR(500) NULL DEFAULT NULL,
  `message_enc` TEXT NULL DEFAULT NULL,
  `snoozed_until` DATETIME NULL DEFAULT NULL,
  `status` ENUM('scheduled', 'fired', 'missed', 'done', 'dismissed') NOT NULL DEFAULT 'scheduled',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `idx_reminders_due` (`status`, `remind_at`),
  KEY `idx_reminders_user` (`user_id`, `updated_at`),
  CONSTRAINT `fk_reminders_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_reminders_vault` FOREIGN KEY (`vault_id`) REFERENCES `vaults` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `habits` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `vault_id` CHAR(36) NULL DEFAULT NULL,
  `name` VARCHAR(255) NULL DEFAULT NULL,
  `name_enc` TEXT NULL DEFAULT NULL,
  `description` TEXT NULL DEFAULT NULL,
  `description_enc` TEXT NULL DEFAULT NULL,
  `color` VARCHAR(32) NOT NULL DEFAULT 'sage',
  `icon` VARCHAR(32) NOT NULL DEFAULT 'check-circle',
  `frequency_type` ENUM('daily', 'weekdays', 'times_per_week', 'interval') NOT NULL DEFAULT 'daily',
  `frequency_config` JSON NOT NULL,
  `target_count` INT UNSIGNED NOT NULL DEFAULT 1,
  `start_date` DATE NOT NULL,
  `end_date` DATE NULL DEFAULT NULL,
  `freeze_allowance` INT UNSIGNED NOT NULL DEFAULT 2,
  `archived` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at` DATETIME NULL DEFAULT NULL,
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `idx_habits_user` (`user_id`, `archived`),
  KEY `idx_habits_vault` (`vault_id`),
  CONSTRAINT `fk_habits_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_habits_vault` FOREIGN KEY (`vault_id`) REFERENCES `vaults` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `habit_logs` (
  `id` CHAR(36) NOT NULL,
  `habit_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `log_date` DATE NOT NULL,
  `count` INT UNSIGNED NOT NULL DEFAULT 1,
  `status` ENUM('done', 'skipped', 'frozen') NOT NULL DEFAULT 'done',
  `note` TEXT NULL DEFAULT NULL,
  `note_enc` TEXT NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_habit_log_date` (`habit_id`, `log_date`),
  KEY `idx_habit_logs_user` (`user_id`, `log_date`),
  CONSTRAINT `fk_habit_logs_habit` FOREIGN KEY (`habit_id`) REFERENCES `habits` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_habit_logs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `push_subscriptions` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `device_id` VARCHAR(64) NOT NULL,
  `endpoint` TEXT NOT NULL,
  `keys_json` JSON NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_push_user_device` (`user_id`, `device_id`),
  CONSTRAINT `fk_push_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sync_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` CHAR(36) NOT NULL,
  `entity_type` VARCHAR(32) NOT NULL,
  `entity_id` CHAR(36) NOT NULL,
  `action` ENUM('create', 'update', 'delete') NOT NULL,
  `version` INT UNSIGNED NOT NULL,
  `synced_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sync_user_time` (`user_id`, `synced_at`),
  CONSTRAINT `fk_sync_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `refresh_tokens` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `device_label` VARCHAR(128) NULL DEFAULT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_refresh_token_hash` (`token_hash`),
  KEY `idx_refresh_user` (`user_id`),
  CONSTRAINT `fk_refresh_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `login_attempts` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ip_address` VARCHAR(45) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `attempted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `success` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_attempts_ip_time` (`ip_address`, `attempted_at`),
  KEY `idx_attempts_email_time` (`email`, `attempted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
