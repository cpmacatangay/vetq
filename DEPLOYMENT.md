# Deploying VetQ at a Clinic

VetQ runs entirely on the clinic's local network: one Node.js process serves the API, the SSE live-update stream and the built web app, backed by a single SQLite file. No cloud account or internet connection is needed at runtime. This guide covers a production install, running it as a service, screens, security, backups, upgrades and the pre-handover check.

## 1. What you need

| Item | Requirement |
| --- | --- |
| Host machine | Small always-on PC, mini-PC or server on the clinic LAN (Windows 11, Linux or macOS) with a static LAN IP or DHCP reservation and a UPS if available |
| Runtime | Node.js **26.13+** and npm 11+ |
| Screens | One Chromium browser (Chrome/Edge) per device: touch kiosk, waiting-room display, reception/clinical workstation(s) |
| Disk | The app (~100 MB with dependencies) plus `<DATA_DIR>` for the database, backups and optional ~90 MB Kokoro TTS model |
| Ports | One TCP port for the app (default `3000`; use `443` behind a TLS reverse proxy if required) |
| Internet | Only for the initial `npm ci`, optional `npm run setup-tts` model download and software upgrades; not for daily operation |

## 2. Fresh install

```bash
git clone https://github.com/cpmacatangay/vetq.git
cd vetq
npm ci
npm run setup-tts        # optional local Kokoro-82M model (~90 MB into DATA_DIR/models); falls back to browser speech if skipped
npm run build            # builds client/dist served by the Node server
```

Create the first administrator with a clinic-specific strong password:

```bash
npm run create-admin -- --username <admin-username> --password "<strong-password>" --name "<Admin Name>"
```

Start the server and confirm `http://localhost:3000/api/health` returns `{"ok":true}`:

```bash
npm start
```

Create the remaining accounts through `/admin` → Users (use `receptionist` and `clinical` roles rather than sharing the admin account). Then create the clinic's rooms and visit reasons (and ticket prefixes such as `C` for Consultation, `G` for Grooming) under `/admin`.

## 3. Configuration

Set these as environment variables in the service definition (recommended). `.env.example` is a reference template: `npm start` does **not** read a `.env` file automatically, so either define the variables in the service (NSSM/systemd as shown below), or start the server with `node --env-file=.env server/src/index.ts` if you keep a local gitignored `.env`.

| Variable | Default | Production guidance |
| --- | --- | --- |
| `PORT` | `3000` | Change if the port is taken or you run behind a reverse proxy |
| `DATA_DIR` | `./data` | Put on a local disk included in clinic backups; contains `vetq.db` and `backups/` |
| `CLINIC_TZ` | OS timezone | Set the clinic's IANA timezone (e.g. `America/New_York`) — used for clinic days, reports, ticket reset and backup names; also editable in `/admin` → Settings |
| `KOKORO_VOICE` | `am_michael` | Any bundled `kokoro-js` voice (e.g. `af_heart`, `af_bella`, `bf_emma`) |
| `KOKORO_MODEL_DIR` | `<DATA_DIR>/models` | Keep alongside the data if you move `DATA_DIR` |
| `DISPLAY_URL` | `http://localhost:5173/display` | Set to the production display URL for `npm run display`: `http://<host-ip>:3000/display` |

> **Static assets are cached at server startup.** Always restart `npm start` after `npm run build` or an upgrade; a running server will otherwise keep serving the old asset list.

## 4. Run as a service

Use a dedicated OS account that owns the checkout and `DATA_DIR`, with the working directory set to the repository root.

### Windows (NSSM or Task Scheduler)

NSSM example (adjust paths and the Node version folder):

```powershell
nssm install VetQ "C:\Program Files\nodejs\node.exe" "server\src\index.ts"
nssm set VetQ AppDirectory "C:\vetq"
nssm set VetQ AppEnvironmentExtra PORT=3000 DATA_DIR=C:\vetq\data CLINIC_TZ=America/New_York KOKORO_MODEL_DIR=C:\vetq\data\models
nssm set VetQ Start SERVICE_AUTO_START
nssm start VetQ
```

Task Scheduler alternative: create a **At startup** task, "Start a program" `C:\Program Files\nodejs\node.exe`, arguments `server\src\index.ts`, **Start in** `C:\vetq`, set the environment variables at the machine level, and enable "Restart on failure".

### Linux (systemd)

`/etc/systemd/system/vetq.service`:

```ini
[Unit]
Description=VetQ clinic queue
After=network.target

[Service]
Type=simple
User=vetq
WorkingDirectory=/opt/vetq
Environment=PORT=3000
Environment=DATA_DIR=/var/lib/vetq
Environment=CLINIC_TZ=America/New_York
Environment=KOKORO_MODEL_DIR=/var/lib/vetq/models
ExecStart=/usr/bin/node server/src/index.ts
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now vetq
```

Logs go to stdout/stderr (`journalctl -u vetq -f` on Linux, the NSSM log or captured output on Windows). The application also records staff actions in the in-app audit log.

## 5. Clinic screens (LAN devices)

Point every device at the host's LAN address (for example `http://192.168.1.50:3000`):

- **Kiosk** `http://<host-ip>:3000/kiosk` — open full-screen on the touch monitor, e.g.
  `chrome.exe --kiosk --incognito --no-first-run http://<host-ip>:3000/kiosk`
- **Public display** — on the waiting-room screen use the launcher so autoplay is allowed:
  `set DISPLAY_URL=http://<host-ip>:3000/display && npm run display` (PowerShell: `$env:DISPLAY_URL="http://<host-ip>:3000/display"; npm run display`). The launcher starts Chrome/Edge with `--autoplay-policy=no-user-gesture-required`, showing the chime + Kokoro announcement automatically. Set `CHROME_PATH` if the browser is installed in a non-standard location.
- **Staff / admin** `http://<host-ip>:3000/staff` and `/admin` — normal browser tab on reception and clinical workstations; `/login` redirects to the staff sign-in.

Allow only the app port through the host firewall on the local subnet; do not expose it to the internet without a TLS reverse proxy (Caddy, nginx, IIS ARR) and network hardening.

## 6. Security checklist before handover

- [ ] Every staff account has its own username and a strong password; the admin account is not shared.
- [ ] `CLINIC_TZ` matches the clinic (check a report date and backup filename).
- [ ] Host firewall allows the app port only from the clinic LAN/VLAN.
- [ ] If remote access is ever required, terminate TLS at a reverse proxy and restrict access; VetQ itself is HTTP on the LAN.
- [ ] `DATA_DIR` sits on a disk included in the clinic's backup routine; the 14 daily snapshots in `DATA_DIR/backups/` are mirrored off the host.
- [ ] Devices are locked to kiosk/display mode or standard user accounts without shell access.
- [ ] The Clinic's room names, visit reasons and ticket prefixes are tested against real workflows (call next, start service, complete, transfer, hold/return, no-show).

## 7. Backups and restore

VetQ writes `DATA_DIR/backups/vetq-YYYY-MM-DD.db` at startup and every 24 hours, keeping the 14 most recent daily snapshots. To restore:

1. Stop the VetQ service.
2. Replace `DATA_DIR/vetq.db` with the chosen backup (`vetq-YYYY-MM-DD.db`).
3. Delete any stale `vetq.db-wal` and `vetq.db-shm` beside it.
4. Start the service and verify tickets and settings in `/staff` and `/admin`.

Rehearse a restore on a copy of the database before going live.

## 8. Upgrading a deployed clinic

```bash
# 1. Stop the VetQ service (so the database is quiescent and assets are reloaded)
# 2. Take a manual copy of DATA_DIR/vetq.db (or confirm today's backup exists)
git pull
npm ci
npm run build
# 3. Start the service again
```

Schema migrations in `server/src/migrations/` run automatically at startup. After upgrading, run through the pre-handover checklist below. Never delete `DATA_DIR` during an upgrade.

## 9. Pre-handover verification

Run these on the actual host and clinic devices before declaring the install complete:

- [ ] `npm run build` passes; `npm test` and `npm run test:e2e` pass on the release commit (or CI is green on `main`).
- [ ] `http://<host-ip>:3000/api/health` returns `{"ok":true}` from a second device on the LAN.
- [ ] `/staff` and `/admin` sign in at desktop, tablet (≈820px) and phone (≈390px) widths; the non-admin account shows the branded access-denied card at `/admin`.
- [ ] `/kiosk` takes a walk-in in three taps on both the 1920×1080 and 1080×1920 touch monitors; Cancel/Back work; the 60-second idle reset returns to home.
- [ ] `/display` shows called tickets and next-up on both orientations; calling the next ticket at `/staff` produces the chime and spoken "Ticket <code>, Room <n>" (or browser speech fallback if the Kokoro model is absent).
- [ ] Call next, recall, start service ("Visitor arrived: start service"), complete, skip, no-show, hold, return, cancel, transfer (including occupied-room warning) all work with two staff devices open and stay in sync in under two seconds.
- [ ] Reports daily/range summaries and CSV export match the day's tickets.
- [ ] A backup file exists in `DATA_DIR/backups/` and a restore drill has been completed.
- [ ] Staff have been shown the admin screens (rooms, visit reasons/prefixes, users, settings, audit, delete/purge) and know that deletions are audited and require confirmation.

## 10. Support notes

- **Client cannot load / blank page after an update** — the server was not restarted after `npm run build`; restart the service.
- **No sound on the display** — launch it with `npm run display` (or the `--autoplay-policy=no-user-gesture-required` flag) and check the display badge ("Audio muted" means announcements are disabled in `/admin` → Settings; "Audio unavailable" means neither Kokoro nor browser speech worked).
- **Wrong date for reports or ticket reset** — check `CLINIC_TZ` and `/admin` → Settings → Clinic timezone.
- **Tickets missing from today** — check the clinic's timezone/date and whether the hourly sweep archived unfinished previous-day tickets (expected).
