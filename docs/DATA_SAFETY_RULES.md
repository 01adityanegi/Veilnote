# Veilnote Data-Safety Rules & Support Playbook

## 1. Root-Cause Summary (S0 Incident)
Two bugs were reported: notes disappearing after a few days, and the app opening a fresh/blank page instead of the user's notes and last state.
- **Google OAuth lacked refresh tokens:** `GoogleAuthController::establishSession` never issued a refresh token, so sessions expired after PHP's session lifetime and sync stopped silently.
- **Eviction + starter-note overwrite:** When IndexedDB was evicted (e.g., Safari 7-day ITP or expired 30-day refresh token) while unauthenticated, `ensureInitialLocalNotes()` seeded 3 default starter notes over the empty store.
- **Vault sync skipped:** `SyncService::processSync` ignored `entity_type === 'vault'`, causing `fk_notes_vault` 500 errors on vault note sync.
- **Autosave race:** `editor.js` used a 450ms debounce with no `visibilitychange`/`pagehide`/`beforeunload`/`freeze` flush.
- **Fresh page on launch (Bug 2):** `app.js` hardcoded `activeTab = 'notes'`, did not `await checkSession()` before rendering, and stored `onboardingCompleted` only in evictable IndexedDB.

## 2. Developer Data-Safety Rules (Mandatory)
1. **Never delete user data automatically.** No code path may call `indexedDB.deleteDatabase`, `store.clear()`, or `DELETE FROM notes` except an explicit, confirmed user action or the guarded `cron/purge_trash.php` job.
2. **Pull is MERGE, never replace.** Missing, empty, paginated, 401, or 500 server responses must never delete local notes.
3. **Always take a 30-day safety snapshot** (`createPreUpgradeSnapshot`) before any schema upgrade, backup replace-import, or bulk restore.
4. **Logout clears only session state and tokens**, never local notes, tasks, habits, or boards.
5. **Vault ciphertext never leaves the device in plaintext** and is never decrypted server-side during recovery.
6. **UTC everywhere** for server timestamps (`UTC_TIMESTAMP()`, `gmdate()`).

## 3. Support Playbook
If a user reports missing notes:
1. Ask them to open **Recently removed** (Trash filter) and tap **Restore all** if notes are there.
2. Ask them to open **Settings > Backup & Recovery** and tap **Restore all from last backup**.
3. If still missing, check `notes_audit` and `data_loss_alerts` for their `user_id`, and run `php scripts/recover_lost_notes.php --dry-run --backup-db=<scratch_db>` on the production host before applying recovery.
