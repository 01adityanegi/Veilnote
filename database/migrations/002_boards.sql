-- Migration 002: Veilnote Whiteboard ("Board") table

CREATE TABLE IF NOT EXISTS `boards` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `vault_id` CHAR(36) NULL DEFAULT NULL,
  `title` VARCHAR(255) NULL DEFAULT NULL,
  `title_enc` TEXT NULL DEFAULT NULL,
  `paper_style` ENUM('white', 'cream', 'chalkboard', 'transparent') NOT NULL DEFAULT 'white',
  `layers_json` LONGTEXT NULL DEFAULT NULL,
  `layers_enc` LONGTEXT NULL DEFAULT NULL,
  `thumbnail_blob` MEDIUMTEXT NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at` DATETIME NULL DEFAULT NULL,
  `version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `idx_boards_user` (`user_id`, `updated_at`),
  KEY `idx_boards_vault` (`vault_id`),
  CONSTRAINT `fk_boards_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_boards_vault` FOREIGN KEY (`vault_id`) REFERENCES `vaults` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
