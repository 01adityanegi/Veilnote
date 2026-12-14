-- Migration 012: Google OAuth 2.0 (PKCE/OIDC), Account Linking & Data Recovery
-- STRICTLY ADDITIVE: Zero DROP, TRUNCATE, RENAME, or destructive ALTERs.
-- Existing users, passwords, vaults, notes, tasks, habits, and boards remain untouched.

ALTER TABLE `users`
  MODIFY COLUMN `password_hash` VARCHAR(255) NULL DEFAULT NULL;

CREATE TABLE IF NOT EXISTS `auth_identities` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `provider` ENUM('google') NOT NULL DEFAULT 'google',
  `provider_user_id` VARCHAR(191) NOT NULL,
  `email_at_link` VARCHAR(255) NOT NULL,
  `email_verified` TINYINT(1) NOT NULL DEFAULT 0,
  `linked_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_login_at` DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_provider_sub` (`provider`, `provider_user_id`),
  KEY `idx_auth_id_user` (`user_id`),
  CONSTRAINT `fk_auth_id_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `oauth_states` (
  `state_hash` CHAR(64) NOT NULL,
  `nonce` VARCHAR(128) NOT NULL,
  `code_verifier` VARCHAR(128) NOT NULL,
  `mode` ENUM('login', 'link') NOT NULL DEFAULT 'login',
  `user_id` CHAR(36) NULL DEFAULT NULL,
  `return_to` VARCHAR(255) NOT NULL DEFAULT '/',
  `expires_at` DATETIME NOT NULL,
  `used_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`state_hash`),
  KEY `idx_oauth_exp` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `login_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` CHAR(36) NOT NULL,
  `method` VARCHAR(32) NOT NULL,
  `ip_hash` CHAR(64) NOT NULL,
  `ua_family` VARCHAR(64) NOT NULL DEFAULT '',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_login_ev_user` (`user_id`, `created_at`),
  CONSTRAINT `fk_login_ev_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vault_recovery_keys` (
  `id` CHAR(36) NOT NULL,
  `vault_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `wrapped_key_enc` TEXT NOT NULL,
  `key_version` INT UNSIGNED NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `rotated_at` DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_vrec_vault` (`vault_id`),
  KEY `idx_vrec_user` (`user_id`),
  CONSTRAINT `fk_vrec_vault` FOREIGN KEY (`vault_id`) REFERENCES `vaults` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_vrec_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `device_sessions` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `refresh_token_id` CHAR(36) NULL DEFAULT NULL,
  `device_name` VARCHAR(120) NOT NULL DEFAULT 'Browser',
  `ua_family` VARCHAR(64) NOT NULL DEFAULT '',
  `last_active_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `revoked_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_dev_user` (`user_id`, `revoked_at`),
  CONSTRAINT `fk_dev_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
