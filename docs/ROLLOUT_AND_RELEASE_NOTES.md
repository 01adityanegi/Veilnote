# Veilnote v3.0 Release Notes, Rollout Plan & Go/No-Go Report

## 1. Release Notes (User-Facing)

- **Continue with Google & Account Linking:** Sign in with Google via server-side OAuth 2.0 PKCE + OIDC. Existing accounts with matching verified emails link automatically without losing any notes, tasks, habits, boards, or Safe Folder items.
- **Easy Login & Verified Data Restore:** Signing in on a new device shows a live restore progress screen and verifies restored counts and checksums against the server.
- **Backups, Device Management & Offline Passcode:** Export/import full ZIP or JSON backups (Safe Folder items remain encrypted), manage signed-in devices, and set an offline local passcode for Google-only accounts.
- **Voice Flow:** Floating glass voice capsule with hold-to-talk, hands-free mode, smart punctuation/self-correction cleanup, personal dictionary, Command mode, and selection-aware rewrites.
- **Design Refresh:** 8-point spacing grid, 5 accent color palettes, Calm mode, note card density options, editor reading width, and English/Hindi localization.

## 2. Migration & Rollback Runbook

1. **Pre-flight Backup:** Run `./scripts/backup_and_verify.sh` to create a timestamped compressed `mysqldump` + `uploads/` archive and verify scratch-DB row counts before touching production.
2. **Apply Additive Migration:** Run `database/migrations/012_google_auth_and_recovery.sql` (strictly additive: `users.password_hash NULL DEFAULT NULL`, `auth_identities`, `oauth_states`, `login_events`, `vault_recovery_keys`, `device_sessions`).
3. **Verify Legacy Fixture:** Run `php database/seed_legacy_fixture.php` on staging and verify row counts and SHA-256 checksums before/after.
4. **Rollback:** If needed, set `GOOGLE_AUTH_ENABLED=false` in `.env` for instant kill-switch without downtime, or run `database/migrations/012_rollback.sql` to remove only the new v3 tables.

## 3. Staged Rollout Plan

- **Stage 0 (Canary / Owner only):** Deploy with `GOOGLE_AUTH_ENABLED=true` restricted to internal/owner test accounts; verify live OAuth callback, `012` migration, and `/api/recovery/summary`.
- **Stage 1 (Small Beta Group):** Enable for 5–10% of opted-in testers across Android Chrome and iOS Safari standalone PWA; monitor `login_events`, `sync_log`, and push delivery acks for 48 hours.
- **Stage 2 (General Availability):** Enable for 100% of users with `GOOGLE_AUTH_ENABLED=true` and monitor error logs (`oauth_states`, `device_sessions`, `SyncService`).

## 4. Go / No-Go Report

| Gate | Status | Evidence |
| --- | --- | --- |
| Additive-only migrations & rollback | **PASS** | `tests/phase1_v3_data_safety.test.mjs`, `012_google_auth_and_recovery.sql`, `012_rollback.sql` |
| Google PKCE/OIDC & linking logic | **PASS** (static/unit) | `tests/phase2_v3_google_auth.test.mjs`, `GoogleAuthService.php`, `GoogleAuthController.php` |
| Recovery, ZIP/JSON backup & devices | **PASS** | `tests/phase3_v3_recovery.test.mjs`, `RecoveryService.php`, `backup.js`, `recovery.js` |
| Offline precache & quota safety | **PASS** | `tests/phase4_v3_offline.test.mjs`, `offline.js`, `sw.js` |
| Voice Flow cleanup & commands | **PASS** | `tests/phase5_v3_voice_flow.test.mjs`, `voice_cleanup.js`, `voice_flow.js` |
| Design tokens, i18n & Component Gallery | **PASS** | `tests/phase6_v3_ui.test.mjs`, `tokens.css`, `i18n.js`, `component_gallery.js` |
| Zero emoji, zero CDN, zero inline script | **PASS** | `tests/phase7_v3_regression.test.mjs` |
| Live PHP 8.2 / MySQL 8 & real Google OAuth | **UNVERIFIED** | `php`/`mysql` not installed in local environment; listed on Manual Device Checklist |
| Real-device Lighthouse, axe & Voice WER | **UNVERIFIED** | Browser DevTools remote debugging & hardware mic not connected; listed on Manual Device Checklist |

**Recommendation:** **CONDITIONAL GO** — Automated Node regression suite and static security gates are 100% green; complete the **UNVERIFIED** live PHP/MySQL staging run and Manual Device Checklist on Android & iPhone before Stage 2 GA.
