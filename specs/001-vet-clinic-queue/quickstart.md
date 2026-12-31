# Quickstart Validation Guide: Vet Clinic Queue Management System

**Feature**: `001-vet-clinic-queue` | **Date**: 2026-12-30
**References**: [plan.md](./plan.md), [data-model.md](./data-model.md),
[contracts/rest-api.md](./contracts/rest-api.md), [contracts/sse.md](./contracts/sse.md)

This guide describes how to run the finished feature and validate it end to end against the
spec's user stories and success criteria. It contains no implementation code; the app is
built by `/speckit-implement` from `tasks.md`.

## Prerequisites

- Node.js 26.13+ and npm 11+ (verified on the development machine)
- No database server, no internet connection at runtime
- Chromium browser (Chrome or Edge) for each kiosk, display, and staff device
- For automated E2E tests: Playwright Chromium (`npx playwright install chromium` once)

## Setup

```bash
npm ci                      # installs server, client, and test dependencies
npm run build               # builds the client SPA into client/dist
npm run create-admin -- --username admin   # prompts for password; creates the first admin
```

The SQLite database is created at `data/vetq.db` on first start (migrations run
automatically and seed one active room "Room 1", the default visit reasons, the clinic
timezone, and `appointments_before_walkins = true`). Optional environment variables: `PORT`
(default 3000), `DATA_DIR` (default `./data`), `CLINIC_TZ` (IANA zone; defaults to the
server's timezone). Backup files are written to `data/backups/vetq-YYYY-MM-DD.db`; the
backup/restore procedure is documented in `README.md`.

## Run

```bash
npm start                   # production server at http://localhost:3000
# or during development:
npm run dev                 # server with reload + Vite dev server for the client
```

Open the screens in separate browser windows/profiles:

| Screen | URL | Notes |
| --- | --- | --- |
| Kiosk | `http://localhost:3000/kiosk` | touch monitor, fullscreen/kiosk mode |
| Public display | `http://localhost:3000/display` | audio announcements play automatically |
| Staff console | `http://localhost:3000/staff` | sign in with the admin account created above |
| Administration | `http://localhost:3000/admin` | sign in as admin |

## Manual validation scenarios

### 1. Walk-in ticketing, idempotency, and Check my ticket (US1, FR-001–004, FR-006–008, SC-001, SC-010)

1. Open `/kiosk`. Confirm the home screen has one primary "Take a ticket" action and a
   secondary "Check my ticket" action.
2. Tap through the flow: start, choose a visit reason from the list, enter a pet name and
   owner name with the on-screen keyboard, confirm — at most 3 taps outside the keyboard.
3. Expect: the ticket number is shown large, along with position in line and an estimated
   wait range captured as two values; the range width is no wider than 50% of its midpoint
   plus 10 minutes.
4. Double-tap confirm or retry the request (devtools throttling): exactly one ticket is
   issued. A manually repeated request with the same `requestId` returns the same ticket.
5. Leave the kiosk idle for 60 seconds mid-flow: the session is discarded and home returns.
6. From home, tap "Check my ticket" and enter the ticket number: status, position, and
   estimate appear; no pet or owner name is shown. Give permission to another ticket: the
   first ticket's position updates within 2 seconds without reloading.
7. Repeat the flow twice with the same visit reason: codes increment by 1 with no duplicates
   (e.g., K01, K02 for Check-up); a different reason uses its own prefix and sequence (G01 for
   Grooming).

### 2. Staff calls the next visitor (US2, FR-009–017, FR-019–020, SC-002, SC-004)

1. Open `/staff` and sign in. Confirm the waiting list matches kiosk tickets in order.
2. Choose a room and press "Call next" (two actions at most). The first waiting ticket
   becomes `called`.
3. Press "Recall": the display re-announces the ticket and moves it to the top of the called
   list; the recall count increments.
4. Press "Skip", "No-show", or "Hold", then "Return to queue": the ticket is back at its
   original position. Cancel is available for a waiting, called, or on-hold ticket.
5. In two browser windows signed in as two staff users, press "Call next" simultaneously for
   one waiting ticket: exactly one window receives it; the other sees the refreshed queue.
6. Try actions as each role: receptionist cannot start/complete service; clinical cannot
   cancel or add a walk-in; admin can do both. Separate role-capable actions succeed.
7. As receptionist or admin, add a walk-in from the staff console (visit reason, pet name,
   owner name): it appears in the waiting list. Clinical staff see no add action and the
   endpoint returns `403 FORBIDDEN`.

### 3. Public display and announcements (US3, FR-022–024, SC-003, SC-006)

1. Open `/display` in a second window (audio announcements play automatically; launch the
   display browser with `--autoplay-policy=no-user-gesture-required` for unattended use).
2. Call a ticket from `/staff`: the display shows the ticket number, pet name, and room
   within 2 seconds, plays a chime once, and speaks "Ticket N, Room X" once in English.
3. Recall the ticket: exactly one new chime and announcement plays.
4. Confirm the display shows at most 5 called tickets (newest first) and at most 5 next
   waiting tickets; older calls drop off. Owner names, visit reasons, and codes never appear.
5. Disable announcements in `/admin` settings: the badge reads "Audio muted" and the
   visual call still updates.
6. Stand 3 m back (or scale the window to emulate 3 m at 1920x1080): numbers and room names
   are legible.

### 4. Priority and appointment management (US4, FR-005, FR-009, FR-015, FR-021)

1. Mark a waiting ticket urgent with a reason: it moves ahead of all standard tickets but
   behind any earlier urgent ticket. Return it to standard: it goes back to its ordering
   position; urgent can no longer be set once the ticket is called.
2. In `/staff` or `/admin`, create an appointment with a scheduled time and visit reason
   (the display code is auto-generated from the visit reason). Check in at the kiosk with
   the code (or its phone): a ticket flagged as an appointment is issued. With
   appointments-before-walk-ins on (the default), it precedes standard walk-ins.
3. Create two booked appointments with the same phone number, one today and one later:
   phone check-in picks today's earliest. Enter an unknown code: the kiosk offers a regular
   walk-in ticket.
4. Check in the same appointment twice: the second attempt is rejected with a clear message.
5. With appointments-before-walk-ins off, standard appointment tickets wait in arrival order.

### 5. Landscape and portrait touch screens (US5, FR-025–026, SC-005)

1. Resize the browser to 1920x1080 (landscape), then 1080x1920 (portrait), on `/kiosk` and
   `/display`: the layout rearranges with no clipping, overlap, or horizontal scrolling.
2. Rotate mid-way through the kiosk check-in: entered info is preserved.
3. Inspect controls: each interactive target is at least 48 px across; status is shown with
   text or icon, not colour alone; form fields have labels; focus is visible; reduced-motion
   OS setting disables non-essential motion.
4. On `/staff` and `/admin`: confirm keyboard operation of all controls and tablet-width
   layout; dual-orientation rotation is **not** required for staff/admin screens.

### 6. Multi-room routing and transfers (US6, FR-018, FR-021)

1. As admin, create at least two rooms under `/admin`.
2. Call a ticket to Room 1, then assign another ticket to Room 1: a warning appears listing
   every ticket currently called or in service in that room and requires confirmation.
   Transferring a called or in-service ticket to an occupied room shows the same warning;
   cancelling it changes nothing.
3. Transfer the in-service ticket from Room 1 to Room 2: the room updates everywhere and the
   ticket detail still shows the earlier room in its event history.
4. Try deactivating Room 2 when it is the last active room: rejected (`LAST_ROOM`). Same for
   the last visit reason (`LAST_REASON`) and last active admin (`LAST_ADMIN`).
5. Deactivate a room (when another active room exists): it disappears from room choices; old
   tickets keep the room name in history.

### 7. Reports and audit (US7, FR-020, FR-027–028, FR-031–032, SC-007, SC-011, SC-012)

1. After a day with known outcomes, open the daily summary: issued, completed, skipped,
   no-show, cancelled, and unfinished counts and averages match the ticket history; by-room
   and by-hour breakdowns match.
2. Select a date range and confirm both the from and to dates are included. Export CSV: the
   file opens in a spreadsheet with the FR-028 columns and one row per ticket.
3. For a 12-month range (seeded or accumulated data), the summary and CSV export each finish
   in under 2 seconds (SC-011).
4. As admin, view the audit log: every call, recall, skip, transfer, settings change, and
   deletion is listed with actor and time.
5. Delete a ticket as admin: confirmation is required; the ticket disappears from history
   with its events; the deletion appears in the audit log, which has no edit/delete endpoint.

### 8. Resilience and resync (FR-029–030, SC-009)

1. Restart the server while screens are open: within a few seconds each screen reconnects
   and shows the same queue state; no ticket is lost.
2. Reload or restart the kiosk or display device: state restores from the server.
3. Disconnect a screen from the network for up to 5 minutes (or use browser devtools offline
   mode): the screen shows "Reconnecting…", keeps its last state read-only, and resyncs on
   restore. A staff console mid-action either fully completed the action or did not apply it.
4. Leave a ticket waiting overnight: the next day it is archived as unfinished, the ticket
   per-reason code sequence resets to 01, and the archived ticket still appears in history and reports.

### 9. Backup and restore (FR-033, SC-013)

1. After startup, confirm `data/backups/vetq-<today>.db` exists (a second file appears after
   24 hours; at most 14 are kept).
2. Following the `README.md` restore procedure (stop server, replace `data/vetq.db` with a
   backup, remove stale `-wal`/`-shm` files, start server), confirm 100% of tickets and
   settings present at backup time are restored.

## Automated validation

```bash
npm test                    # Vitest: domain unit tests + Fastify inject integration tests
npm run test:e2e            # Playwright: E2E in landscape (1920x1080) and portrait
                            # (1080x1920) projects, multi-context concurrency, offline resync
```

Expected: all tests pass. Suites map to user stories and FR/SC IDs in their names:

| Suite | Covers |
| --- | --- |
| `server/tests/unit/` | ordering, lifecycle transitions, wait estimate (width bound), validation (FR-002, FR-004, FR-009, FR-013–015, FR-019) |
| `server/tests/integration/` | every endpoint in `contracts/rest-api.md`, permissions, concurrency, idempotency, kiosk status privacy, last-active guards, public rate limits (60/min/IP), 150-ticket-day integrity (SC-004), SSE, reports incl. 55k-ticket timing (SC-011), audit reconciliation (SC-012), backup/restore (SC-013) |
| `client/tests/` | kiosk flow incl. Check my ticket, orientation hook, TouchButton sizing, display announcement trigger and badge, staff keyboard/focus behavior |
| `e2e/kiosk.spec.ts` | US1, SC-001, SC-010 |
| `e2e/staff-queue.spec.ts` | US2, US4, US6, SC-002, SC-004 |
| `e2e/display.spec.ts` | US3, FR-022–024, SC-003, SC-006 |
| `e2e/orientation.spec.ts` | US5, SC-005 |
| `e2e/reports.spec.ts` | US7, SC-007, SC-011, SC-012 |
| `e2e/resilience.spec.ts` | FR-029–030, FR-033, SC-009, SC-013 |

## Definition of done

- All automated suites above pass.
- Every manual scenario 1–9 passes on the clinic's actual touch monitor in its mounted
  orientation.
- `spec.md` and its checklists remain satisfied and every FR-001–FR-033 / SC-001–SC-013 has
  at least one test or manual scenario mapped above.
