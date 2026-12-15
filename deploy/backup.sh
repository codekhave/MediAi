#!/usr/bin/env bash
# Vigil daily backup: the database and the private files, kept for 14 days. Run by vigil-backup.timer,
# and by install.sh before every migration.
set -euo pipefail
ETC="${VIGIL_ETC:-/etc/vigil}"
BACKUPS="${VIGIL_BACKUPS:-/var/backups/vigil}"
DATA="${VIGIL_DATA:-/var/lib/vigil}"
KEEP_DAYS="${VIGIL_KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUPS"
DBURL="$(sed -n 's#^DATABASE_URL=##p' "$ETC/vigil.env")"
pg_dump --no-owner "$DBURL" | gzip > "$BACKUPS/vigil-db-$STAMP.sql.gz"
# Receipts: a consistent copy even while Vigil is writing (SQLite's own backup), then packed with the files
RECEIPTS="$(sed -n 's#^VIGIL_RECEIPTS_PATH=##p' "$ETC/vigil.env")"
EXTRA=""
if [ -n "$RECEIPTS" ] && [ -f "$RECEIPTS" ]; then
  python3 -c 'import sqlite3,sys; s=sqlite3.connect(sys.argv[1]); d=sqlite3.connect(sys.argv[2]); s.backup(d); d.close()' \
    "$RECEIPTS" "$DATA/receipts-backup.sqlite3"
  EXTRA="receipts-backup.sqlite3"
fi
tar -czf "$BACKUPS/vigil-files-$STAMP.tar.gz" -C "$DATA" media $EXTRA
[ -z "$EXTRA" ] || rm -f "$DATA/$EXTRA"
chmod 600 "$BACKUPS"/vigil-*-"$STAMP".*
find "$BACKUPS" -name 'vigil-*' -mtime +"$KEEP_DAYS" -delete
echo "Backup $STAMP written to $BACKUPS"
