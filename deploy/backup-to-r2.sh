#!/usr/bin/env bash
# Consistent logical MongoDB backup -> Cloudflare R2 (S3-compatible) via rclone.
# Run on a schedule (cron line is in deploy/README.md). Safe to run while the app is live.
set -euo pipefail

#### CONFIG — edit to match your setup ###############################
APP_DIR="${APP_DIR:-$HOME/cassa}"
DB_SIF="$APP_DIR/apptainer/database.sif"
MONGO_URI="mongodb://127.0.0.1:27017/cassa_dashboard"
RCLONE_REMOTE="r2"                 # name of the rclone remote you configured (rclone config)
R2_BUCKET="cassa-backups"          # your Cloudflare R2 bucket
LOCAL_DIR="$HOME/cassa-backups"    # where local copies are kept
KEEP_LOCAL=48                      # local dumps to retain (48 * 30min = last 24h on disk)
#####################################################################

ts="$(date -u +%Y%m%dT%H%M%SZ)"
host="$(hostname -s)"
file="$LOCAL_DIR/cassa_${host}_${ts}.archive.gz"
mkdir -p "$LOCAL_DIR"

# 1) dump straight out of the running mongod (gzipped single-file archive — consistent snapshot)
apptainer exec "$DB_SIF" mongodump --uri="$MONGO_URI" --archive --gzip > "$file"

# 2) sanity check — refuse to upload a suspiciously tiny/empty dump
if [ "$(stat -c%s "$file")" -lt 1000 ]; then
  echo "ERROR: dump looks empty ($file) — NOT uploading" >&2
  rm -f "$file"; exit 1
fi

# 3) upload to R2 at  <bucket>/cassa/YYYY/MM/DD/<file>
day="$(date -u +%Y/%m/%d)"
rclone copyto "$file" "$RCLONE_REMOTE:$R2_BUCKET/cassa/$day/$(basename "$file")" --s3-no-check-bucket

# 4) prune old LOCAL dumps (R2-side retention is a bucket lifecycle rule — see README)
ls -1t "$LOCAL_DIR"/cassa_*.archive.gz 2>/dev/null | tail -n +$((KEEP_LOCAL + 1)) | xargs -r rm -f

echo "OK  $(basename "$file")  ->  $RCLONE_REMOTE:$R2_BUCKET/cassa/$day/  ($(stat -c%s "$file") bytes)"
