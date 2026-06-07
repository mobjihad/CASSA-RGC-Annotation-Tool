# CASSA dashboard — lab-server deployment runbook

Target: a **persistent lab server** (e.g. `plato`) with **outbound internet**, reachable by
researchers **only over the lab LAN via SSH**. Three Apptainer services (mongo / backend / nginx),
auto-restarted by **systemd**, backed up to **Cloudflare R2**, shipped via **push-to-deploy**.

Convention used throughout: the app lives at **`~/cassa`** on the server
(`~/cassa/apptainer/*.sif`, `~/cassa/data/db`, `~/cassa/deploy/…`).

```
Researcher laptop (LAN)              Lab server (~/cassa)
 ssh -L 8080:localhost:8080  ──────▶ nginx :8080 → backend :4000 → mongo :27017
 browser → localhost:8080                       │
                                     mongodump ──(rclone)──▶ Cloudflare R2   (cron, /30 min)
                                     self-hosted runner ◀──(poll)── GitHub    (push → deploy)
```

---

## A. First-time hosting

```bash
# 0) prerequisites on the server (once): apptainer, uidmap, rsync, curl, rclone, git, node
sudo apt-get install -y uidmap rsync curl rclone git
sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
echo 'kernel.apparmor_restrict_unprivileged_userns=0' | sudo tee /etc/sysctl.d/99-userns.conf

# 1) get the code to ~/cassa  (clone your repo, or rsync it over from phaedrus)
git clone <your-repo-url> ~/cassa
cd ~/cassa

# 2) production secrets (NOT committed). APPTAINERENV_* are passed into the backend container.
cat > ~/cassa/.env.production <<'EOF'
APPTAINERENV_JWT_SECRET=<paste a long random string: openssl rand -hex 32>
APPTAINERENV_MONGO_URI=mongodb://127.0.0.1:27017/cassa_dashboard
APPTAINERENV_SEED_ADMIN_USERNAME=mobjihad
APPTAINERENV_SEED_ADMIN_PASSWORD=<change-me>
EOF
chmod 600 ~/cassa/.env.production

# 3) build the three images (needs internet; first build pulls mongo:7 / node:20 / nginx)
npm install && npm run build
cd apptainer
apptainer build -F --fakeroot database.sif database.def
apptainer build -F --fakeroot backend.sif  backend.def
apptainer build -F --fakeroot frontend.sif frontend.def
cd ~/cassa

# 4) install the systemd USER services (crash-restart + start on boot)
mkdir -p ~/.config/systemd/user
cp deploy/systemd/cassa-*.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now cassa-db.service cassa-backend.service cassa-frontend.service
loginctl enable-linger "$USER"      # <-- keeps user services running after you log out / on reboot

# 5) verify
systemctl --user status cassa-db cassa-backend cassa-frontend --no-pager
curl -s -o /dev/null -w 'backend %{http_code}\n' localhost:4000/api/auth/captcha
curl -s -o /dev/null -w 'frontend %{http_code}\n' localhost:8080
```

**Researchers connect** (from a lab machine):
```bash
ssh -L 8080:localhost:8080 <user>@<server-lan-ip>
# then open http://localhost:8080  in their browser
```
> Hardening (optional): make nginx listen on `127.0.0.1:8080` instead of `0.0.0.0` so the app is
> reachable *only* through the SSH tunnel, never bare on the LAN. Edit `apptainer/nginx.conf`
> (`listen 127.0.0.1:8080;`) and rebuild `frontend.sif`.

Crash recovery is automatic: `Restart=always` brings any dead container back in ~3 s; pm2 (inside
the backend) also restarts crashed Node workers; `enable-linger` restarts everything after a reboot.

---

## B. Backups to Cloudflare R2

```bash
# 1) In the Cloudflare dashboard: R2 → create bucket  (e.g. "cassa-backups")
#    R2 → Manage API Tokens → create an S3 token (Access Key ID + Secret).
#    Note your account's S3 endpoint:  https://<ACCOUNT_ID>.r2.cloudflarestorage.com

# 2) configure rclone remote named "r2"
rclone config create r2 s3 \
  provider=Cloudflare \
  access_key_id=<R2_ACCESS_KEY_ID> \
  secret_access_key=<R2_SECRET> \
  endpoint=https://<ACCOUNT_ID>.r2.cloudflarestorage.com \
  acl=private

# 3) test one backup, then a restore-dry-run
~/cassa/deploy/backup-to-r2.sh
rclone ls r2:cassa-backups/cassa/ | tail

# 4) schedule every 30 min via cron
( crontab -l 2>/dev/null; \
  echo '*/30 * * * * '"$HOME"'/cassa/deploy/backup-to-r2.sh >> '"$HOME"'/cassa-backups/backup.log 2>&1' ) | crontab -
```

- DB is tiny (a few MB) — 30-minute snapshots are cheap; tighten to `*/15` if you like.
- **R2-side retention:** add a bucket **lifecycle rule** (R2 → bucket → Settings) to delete objects
  older than e.g. 30 days. The script only prunes *local* copies.
- **Restore** (disaster recovery):
  ```bash
  ~/cassa/deploy/restore-from-r2.sh latest        # newest snapshot, or pass an explicit R2 path
  ```

> Note on "progress": researchers' *in-progress* grid/draw batches live in browser memory only and
> are wiped on refresh **by design** (see CLAUDE.md). "Progress" that must survive a crash =
> committed annotations in Mongo — that's exactly what these backups protect.

---

## C. Push-to-deploy (self-hosted runner)

Works despite the server being LAN-only: the runner connects **outbound** to GitHub and polls for
jobs; GitHub never connects in.

```bash
# 1) GitHub → repo → Settings → Actions → Runners → New self-hosted runner (Linux/x64).
#    Follow its ./config.sh ... command, and when it asks for labels add:  cassa
#    Install it as a service so it survives reboots:
cd ~/actions-runner
sudo ./svc.sh install "$USER"
sudo ./svc.sh start

# 2) the workflow is already in .github/workflows/deploy.yml. Ship like this:
git push origin main          # day-to-day work — does NOT deploy
git push origin release       # promote to live → runner builds + restarts + health-checks
#    (or run it by hand: Actions tab → "Deploy to lab server" → Run workflow)
```

What a deploy does (`deploy/deploy.sh`): pre-deploy R2 backup → `rsync` new code into `~/cassa`
(never touching `data/` or `.env.production`) → `npm build` → rebuild backend+frontend `.sif`
→ restart those two services → health-check `:4000` + `:8080` (fails loudly if unhealthy).
MongoDB is left running untouched (use `deploy/deploy.sh --db` only when `database.def` changes).

---

## D. Day-2 operations

```bash
systemctl --user status  cassa-backend            # health
journalctl --user -u cassa-backend -f             # live logs (or cassa-db / cassa-frontend)
systemctl --user restart cassa-backend cassa-frontend
deploy/deploy.sh                                  # manual build+ship from ~/cassa
deploy/backup-to-r2.sh                            # manual backup now
deploy/restore-from-r2.sh latest                  # restore newest snapshot
```
