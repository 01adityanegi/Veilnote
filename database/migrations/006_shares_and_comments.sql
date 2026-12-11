-- Migration 006: Share Grants, Collaboration Presence, Activity Log & Threaded Comments
-- Charset: utf8mb4, Collation: utf8mb4_unicode_ci

CREATE TABLE IF NOT EXISTS `share_grants` (
  `id` CHAR(36) NOT NULL,
  `item_type` ENUM('note', 'task_list', 'board') NOT NULL,
  `item_id` CHAR(36) NOT NULL,
  `owner_id` CHAR(36) NOT NULL,
  `grantee_id` CHAR(36) NULL DEFAULT NULL,
  `share_token_hash` CHAR(64) NULL DEFAULT NULL,
  `permission` ENUM('view', 'comment', 'edit') NOT NULL DEFAULT 'view',
  `is_e2ee` TINYINT(1) NOT NULL DEFAULT 0,
  `e2ee_ciphertext` LONGTEXT NULL DEFAULT NULL,
  `expires_at` DATETIME NULL DEFAULT NULL,
  `revoked_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_share_token_hash` (`share_token_hash`),
  KEY `idx_share_grantee` (`grantee_id`, `revoked_at`),
  KEY `idx_share_owner` (`owner_id`, `revoked_at`),
  KEY `idx_share_item` (`item_type`, `item_id`),
  CONSTRAINT `fk_share_owner` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_share_grantee` FOREIGN KEY (`grantee_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `share_activity_log` (
  `id` CHAR(36) NOT NULL,
  `item_type` ENUM('note', 'task_list', 'board') NOT NULL,
  `item_id` CHAR(36) NOT NULL,
  `actor_id` CHAR(36) NOT NULL,
  `action` VARCHAR(48) NOT NULL,
  `details` JSON NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_share_act_item` (`item_type`, `item_id`, `created_at`),
  CONSTRAINT `fk_share_act_actor` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `share_presence` (
  `item_type` ENUM('note', 'task_list', 'board') NOT NULL,
  `item_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `last_seen_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`item_type`, `item_id`, `user_id`),
  CONSTRAINT `fk_presence_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `comments` (
  `id` CHAR(36) NOT NULL,
  `target_type` ENUM('note', 'painting') NOT NULL,
  `target_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `parent_id` CHAR(36) NULL DEFAULT NULL,
  `body` VARCHAR(500) NOT NULL,
  `edited_at` DATETIME NULL DEFAULT NULL,
  `deleted_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_comments_target` (`target_type`, `target_id`, `created_at`),
  KEY `idx_comments_parent` (`parent_id`),
  CONSTRAINT `fk_comments_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_comments_parent` FOREIGN KEY (`parent_id`) REFERENCES `comments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
