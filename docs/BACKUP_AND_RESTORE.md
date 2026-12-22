# Veilnote Backup & Restore Runbook

## Automated Daily & Weekly Backups
Run `scripts/backup_and_verify.sh --prune` via cron (recommended daily at 02:00 UTC):

```bash
0 2 * * * DB_NAME=veilnote DB_USER=veilnote_backup DB_PASS=... /bin/bash /path/to/scripts/backup_and_verify.sh --prune >> /var/log/veilnote-backup.log 2>&1
```

### What `backup_and_verify.sh` Does
1. Creates a consistent `--single-transaction` gzipped MySQL dump (`veilnote-YYYYMMDD-HHMMSS.sql.gz`).
2. Archives `public/uploads` if present (`uploads-YYYYMMDD-HHMMSS.tar.gz`).
3. Restores the dump into a temporary scratch database and verifies **identical row counts for every table**.
4. Drops the scratch database only after verification succeeds (fails non-zero if any mismatch).
5. With `--prune`, retains 14 daily dumps and 8 weekly (Sunday) dumps.

## Restoring from Backup
1. Create a scratch database and restore the target dump:
   ```bash
   mysql -u root -e "CREATE DATABASE veilnote_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
   gunzip -c backups/veilnote-YYYYMMDD-HHMMSS.sql.gz | mysql -u root veilnote_restore
   ```
2. Verify row counts and extract missing rows per user before re-inserting into production.
3. Never run `DROP`, `TRUNCATE`, or unguarded `DELETE` on production.

## Guarded Trash Purge
`cron/purge_trash.php` is the only automated job permitted to hard-delete soft-deleted notes (`deleted_at < UTC_TIMESTAMP() - 30 days`):
- Supports `--dry-run`, `--cap-per-run=50`, `--max-pct=25`.
- Aborts and writes an alert to `data_loss_alerts` if any safety cap is exceeded.
- Logs every purged note to `notes_audit` and every run to `trash_purge_runs`.
