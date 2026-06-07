#!/usr/bin/env bash
# Build + (re)deploy the dashboard on the lab server.
# Safe to run by hand OR from the GitHub self-hosted runner.
# Code-only deploy by default: rebuilds backend + frontend, leaves MongoDB untouched.
#   --db   also rebuild/restart the database image (rare; brief mongo blip — data is preserved)
set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/cassa}"
DO_DB=0; [ "${1:-}" = "--db" ] && DO_DB=1
cd "$APP_DIR"

echo "==> [1/6] pre-deploy safety backup to R2"
deploy/backup-to-r2.sh || echo "WARN: backup failed — continuing, but heads up"

echo "==> [2/6] install deps + build frontend dist"
npm ci 2>/dev/null || npm install
npm run build                              # backend tsc + frontend vite -> frontend/dist

echo "==> [3/6] rebuild Apptainer images (fakeroot, overwrite)"
cd apptainer
[ "$DO_DB" = 1 ] && apptainer build -F --fakeroot database.sif database.def
apptainer build -F --fakeroot backend.sif  backend.def
apptainer build -F --fakeroot frontend.sif frontend.def
cd ..

echo "==> [4/6] restart services"
[ "$DO_DB" = 1 ] && systemctl --user restart cassa-db.service
systemctl --user restart cassa-backend.service cassa-frontend.service

echo "==> [5/6] health check"
ok=0
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null localhost:4000/api/auth/captcha && curl -fsS -o /dev/null localhost:8080; then
    ok=1; break
  fi
  sleep 1
done
[ "$ok" = 1 ] || { echo "ERROR: health check failed — check 'journalctl --user -u cassa-backend'"; exit 1; }

echo "==> [6/6] deployed  $(git rev-parse --short HEAD 2>/dev/null || echo '?')  — healthy ✅"
