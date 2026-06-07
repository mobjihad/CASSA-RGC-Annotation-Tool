#!/usr/bin/env bash
# Restore the cassa_dashboard database from a backup archive (R2 or local).
# Usage:
#   deploy/restore-from-r2.sh r2:cassa-backups/cassa/2026/06/07/cassa_plato_20260607T120000Z.archive.gz
#   deploy/restore-from-r2.sh ~/cassa-backups/cassa_plato_20260607T120000Z.archive.gz
#   deploy/restore-from-r2.sh latest          # pull the newest object from R2 automatically
set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/cassa}"
DB_SIF="$APP_DIR/apptainer/database.sif"
MONGO_URI="mongodb://127.0.0.1:27017/cassa_dashboard"
RCLONE_REMOTE="r2"
R2_BUCKET="cassa-backups"
SRC="${1:?give an R2 path (remote:bucket/...), a local .archive.gz, or the word 'latest'}"

tmp="$(mktemp /tmp/cassa-restore.XXXXXX.archive.gz)"
trap 'rm -f "$tmp"' EXIT

case "$SRC" in
  latest)
    newest="$(rclone lsf -R --files-only --format p "$RCLONE_REMOTE:$R2_BUCKET/cassa/" | sort | tail -1)"
    [ -n "$newest" ] || { echo "no backups found in R2"; exit 1; }
    echo "latest = $newest"
    rclone copyto "$RCLONE_REMOTE:$R2_BUCKET/cassa/$newest" "$tmp" ;;
  *:*) rclone copyto "$SRC" "$tmp" ;;     # looks like remote:path
  *)   cp "$SRC" "$tmp" ;;                 # local file
esac

echo
echo ">>> This will DROP the current cassa_dashboard collections and replace them with the backup."
read -r -p ">>> Type YES to proceed: " ok
[ "$ok" = "YES" ] || { echo "aborted."; exit 1; }

apptainer exec "$DB_SIF" mongorestore --uri="$MONGO_URI" --archive --gzip --drop < "$tmp"
echo "restore complete."
