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
tar -czf "$BACKUPS/vigil-files-$STAMP.tar.gz" -C "$DATA" media
chmod 600 "$BACKUPS"/vigil-*-"$STAMP".*
find "$BACKUPS" -name 'vigil-*' -mtime +"$KEEP_DAYS" -delete
echo "Backup $STAMP written to $BACKUPS"
