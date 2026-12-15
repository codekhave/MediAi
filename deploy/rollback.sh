#!/usr/bin/env bash
# Switch Vigil back to the build that ran before the last install. The database is not rolled back:
# restore a backup from /var/backups/vigil only if the newer build changed data in a way the older can't read.
set -euo pipefail
ROOT="${VIGIL_ROOT:-/opt/vigil}"
[ -L "$ROOT/previous" ] || { echo "No previous build to go back to."; exit 1; }
PREV="$(readlink "$ROOT/previous")"
CUR="$(readlink "$ROOT/current")"
[ "$PREV" != "$CUR" ] || { echo "The previous build is already running."; exit 1; }
ln -sfn "$PREV" "$ROOT/current.new" && mv -Tf "$ROOT/current.new" "$ROOT/current"
ln -sfn "$CUR" "$ROOT/previous"
systemctl restart vigil-api
echo "Vigil is back on $(basename "$PREV") (was $(basename "$CUR"))."
