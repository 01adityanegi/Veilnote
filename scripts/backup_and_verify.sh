#!/usr/bin/env bash
set -euo pipefail

# Veilnote Pre-Migration Backup & Scratch-DB Verification Script
# Creates a timestamped compressed MySQL dump + uploads archive,
# restores into a scratch database, and verifies identical row counts per table.

TS="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-3306}"
DB_NAME="${DB_NAME:-veilnote}"
DB_USER="${DB_USER:-root}"
DB_PASS="${DB_PASS:-}"
SCRATCH_DB="${SCRATCH_DB:-veilnote_scratch_${TS//-/_}}"
UPLOADS_DIR="${UPLOADS_DIR:-./public/uploads}"

mkdir -p "$BACKUP_DIR"
DUMP_FILE="$BACKUP_DIR/veilnote-${TS}.sql.gz"
UPLOADS_ARCHIVE="$BACKUP_DIR/uploads-${TS}.tar.gz"

MYSQL_AUTH=(-h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER")
if [ -n "$DB_PASS" ]; then
  MYSQL_AUTH+=("-p${DB_PASS}")
fi

echo "[1/4] Creating compressed MySQL dump: $DUMP_FILE"
mysqldump "${MYSQL_AUTH[@]}" --single-transaction --routines --triggers "$DB_NAME" | gzip -9 > "$DUMP_FILE"

if [ -d "$UPLOADS_DIR" ]; then
  echo "[2/4] Backing up uploads folder: $UPLOADS_ARCHIVE"
  tar -czf "$UPLOADS_ARCHIVE" -C "$(dirname "$UPLOADS_DIR")" "$(basename "$UPLOADS_DIR")"
else
  echo "[2/4] Uploads directory not present ($UPLOADS_DIR), skipping archive."
fi

echo "[3/4] Restoring into scratch database: $SCRATCH_DB"
mysql "${MYSQL_AUTH[@]}" -e "CREATE DATABASE IF NOT EXISTS \`${SCRATCH_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
gunzip -c "$DUMP_FILE" | mysql "${MYSQL_AUTH[@]}" "$SCRATCH_DB"

echo "[4/4] Verifying row counts per table..."
TABLES=$(mysql "${MYSQL_AUTH[@]}" -N -e "SELECT table_name FROM information_schema.tables WHERE table_schema='${DB_NAME}' ORDER BY table_name;")
for tbl in $TABLES; do
  SRC_COUNT=$(mysql "${MYSQL_AUTH[@]}" -N -e "SELECT COUNT(*) FROM \`${DB_NAME}\`.\`${tbl}\`;")
  DST_COUNT=$(mysql "${MYSQL_AUTH[@]}" -N -e "SELECT COUNT(*) FROM \`${SCRATCH_DB}\`.\`${tbl}\`;")
  if [ "$SRC_COUNT" != "$DST_COUNT" ]; then
    echo "ERROR: Row count mismatch on table ${tbl}: source=${SRC_COUNT}, scratch=${DST_COUNT}" >&2
    mysql "${MYSQL_AUTH[@]}" -e "DROP DATABASE IF EXISTS \`${SCRATCH_DB}\`;"
    exit 1
  fi
  echo "  OK ${tbl}: ${SRC_COUNT} rows"
done

mysql "${MYSQL_AUTH[@]}" -e "DROP DATABASE IF EXISTS \`${SCRATCH_DB}\`;"
echo "Backup and scratch-DB verification PASSED."

# Optional rolling retention pruning: keep 14 daily dumps and 8 weekly (Sunday) dumps
if [ "${1:-}" = "--prune" ]; then
  echo "[5/5] Applying rolling retention (14 daily + 8 weekly)..."
  find "$BACKUP_DIR" -name 'veilnote-*.sql.gz' -mtime +14 -print0 | while IFS= read -r -d '' f; do
    DOW=$(date -r "$f" +%u 2>/dev/null || echo "1")
    AGE_DAYS=$(( ( $(date +%s) - $(stat -f %m "$f" 2>/dev/null || stat -c %Y "$f") ) / 86400 ))
    if [ "$DOW" != "7" ] || [ "$AGE_DAYS" -gt 56 ]; then
      rm -f "$f"
    fi
  done
fi
