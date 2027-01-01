# VetQ — Vet Clinic Queue Management System

[![CI](https://github.com/cpmacatangay/vetq/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/cpmacatangay/vetq/actions/workflows/ci.yml)

Self-hosted queue system for a veterinary clinic. One Node.js process serves the REST API,
a Server-Sent Events stream, and a React single-page app with four screens:

| Route | Screen |
| --- | --- |
| `/kiosk` | Touch kiosk: take a walk-in ticket, check in an appointment, check ticket status |
| `/display` | Public now-serving display with audio announcements |
| `/staff` | Staff queue console, ticket detail/actions, appointments, daily reports, history |
| `/admin` | Rooms, visit reasons, users, clinic settings, appointments, audit log, history deletion |

State lives in a single SQLite file (`data/vetq.db`); no database server and no internet
connection are required at runtime.

## Requirements

- Node.js 26.13+ and npm 11+ (Windows 11, Linux, or macOS)
- Chromium browser (Chrome/Edge) for each kiosk, display, and staff device
- For automated E2E tests only: Playwright Chromium (`npx playwright install chromium`)

## Setup

```bash
npm ci
npm run build                  # builds the client SPA into client/dist
npm run setup-tts              # optional: downloads the local Kokoro-82M q8 model (~90 MB) for announcements
npm run create-admin -- --username admin --password "choose-a-strong-password" --name "Admin User"
```

`setup-tts` downloads `onnx-community/Kokoro-82M-v1.0-ONNX` once into `data/models/`
(override with `KOKORO_MODEL_DIR`); after that announcements run fully offline. Without
the model, the display falls back to the browser's speech synthesis voice.

`create-admin` creates the first administrator (flags: `--username`, `--password`, `--name`,
optional `--role`; it prompts if username/password are omitted in a terminal). Start the
server, then sign in at `/staff` or `/admin`.

### Environment variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `DATA_DIR` | `./data` | Directory for `vetq.db` and `backups/` |
| `CLINIC_TZ` | OS timezone | IANA timezone for clinic days, reports, and backup filenames (also editable in `/admin` settings) |
| `KOKORO_VOICE` | `am_michael` | Kokoro announcement voice (e.g. `am_michael`, `af_heart`, `af_bella`, `bf_emma`; voices are bundled with `kokoro-js`) |
| `KOKORO_MODEL_DIR` | `<DATA_DIR>/models` | Local Kokoro ONNX model directory |

## Run

```bash
npm start                      # production server (serves API + built SPA)
npm run dev                    # server watch mode + Vite dev server (client on :5173)
npm run display                # opens Chrome/Edge at /display with autoplay allowed
```

Open `/kiosk`, `/display`, `/staff`, and `/admin` in Chromium on the clinic LAN. The
server synthesizes “Ticket G01, Room 1” with Kokoro TTS (cached per phrase) and the public
display plays it after a Web Audio chime; if the model is unavailable it falls back to the
browser's speech synthesis. Use `npm run display` for the display screen: it launches
Chrome/Edge with `--autoplay-policy=no-user-gesture-required` at `DISPLAY_URL` (default
`http://localhost:5173/display`) so announcements play automatically with no interaction or
status prompt. In a normal browser tab without that flag, the browser may keep audio
suspended until the first click/keypress on the page; a blocked call is held and replayed
silently once unlocked.

## Backup and restore

- On every startup and every 24 hours the server writes a consistent snapshot to
  `data/backups/vetq-YYYY-MM-DD.db` (clinic-local date; same-day copies are replaced).
- The 14 most recent daily backups are kept; older ones are deleted automatically.
- Settings are also retained in the database and therefore included in every backup.

### Restore procedure

1. Stop the VetQ server.
2. Replace `data/vetq.db` with the chosen backup file, for example
   `copy data\backups\vetq-2026-12-30.db data\vetq.db` on Windows or
   `cp data/backups/vetq-2026-12-30.db data/vetq.db` on Linux/macOS.
3. Delete any stale SQLite sidecar files `data/vetq.db-wal` and `data/vetq.db-shm`.
4. Start the server again (`npm start`).
5. Verify tickets and clinic settings in `/staff` and `/admin` match the backup.

## Day-to-day operations

- **Queue**: visitors take tickets at `/kiosk`; staff call/skip/hold/recall/transfer/complete
  tickets at `/staff`. Unfinished tickets from a previous clinic day are archived automatically
  at startup and hourly. Ticket numbers combine a staff-set visit-reason prefix with a
  per-reason daily sequence (e.g. `G01`, `C02`) that resets at the start of each clinic day;
  admins can edit prefixes under `/admin` → Visit reasons.
- **Appointments**: receptionists/admins create appointments in the staff console or `/admin`;
  visitors check in at the kiosk with their code or phone number.
- **Reports**: `/staff` shows the daily summary and exports tickets as CSV for any date range.
- **Retention**: ticket history is kept indefinitely by default. Admins can delete a single
  ticket or purge tickets before a date from `/admin` → Audit; every deletion is recorded in the
  append-only audit log.
- **Public rate limits**: kiosk and public display endpoints are limited to 60 requests per
  minute per IP; staff logins are throttled after repeated failures.

## Contributing

Commit messages, pull-request titles, PR bodies and issues follow one standard, defined in [`CONTRIBUTING.md`](CONTRIBUTING.md) and enforced for PR titles in CI. Enable the local commit hook once per clone with `npm run hooks:install`.

## Deployment

See [`DEPLOYMENT.md`](DEPLOYMENT.md) for the clinic production install: running VetQ as a Windows/Linux service, LAN screens and kiosk/display launch flags, security checklist, backups/restore, upgrades and the pre-handover verification list.

## Tests

```bash
npm test                       # Vitest: server unit/integration + client component tests
npm run test:e2e               # Playwright: flows in landscape 1920x1080 + portrait 1080x1920
```

`npm run test:e2e` starts its own server on an ephemeral port with a temporary data directory
(`CLINIC_TZ` defaults to UTC there). Run `npx playwright install chromium` once if the matching
Chromium build is not present.

## Project layout

```text
server/    Fastify API, SSE, SQLite (node:sqlite), domain rules, tests
client/    React + Vite SPA (kiosk, display, staff, admin), tests
e2e/       Playwright specs and fixtures
specs/     Spec-driven development artifacts for this feature
```
