-- Rollback for Migration 012 (Google Auth & Recovery)
-- Removes ONLY the newly added v3 tables. Existing user tables & data remain intact.

DROP TABLE IF EXISTS `device_sessions`;
DROP TABLE IF EXISTS `vault_recovery_keys`;
DROP TABLE IF EXISTS `login_events`;
DROP TABLE IF EXISTS `oauth_states`;
DROP TABLE IF EXISTS `auth_identities`;
