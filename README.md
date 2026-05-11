# cassa-dashboard

Internal MERN+TS web dashboard for the RGC galaxy-classification effort at CASSA. Replaces the manual PDF-grid + Google Sheet curation workflow used for the RGC1 paper.

LAN-only deployment via Apptainer on the lab HPC `Timeaus`.

## Local development

```bash
cp .env.example .env             # adjust MONGO_URI, JWT_SECRET, paths
npm install                      # installs both workspaces
npm run dev                      # runs backend (:4000) and frontend (:5173) concurrently
```

Backend-only: `npm --workspace backend run dev`
Frontend-only: `npm --workspace frontend run dev`

## Production build

```bash
npm run build
npm --workspace backend start
```

## Tests

```bash
npm test                         # backend Jest suite
```

## Apptainer

```bash
apptainer build database.sif database.def
apptainer build backend.sif backend.def
apptainer build frontend.sif frontend.def

apptainer instance start --bind ./data/db:/data/db database.sif cassa-db
apptainer instance start backend.sif cassa-backend
apptainer instance start --writable-tmpfs frontend.sif cassa-frontend
```

## Default admin

Seeded on first boot — username `mobjihad`, password `@jihad123@`. Change it after first login.


Made with ❤️ by M.O.B. Jihad
