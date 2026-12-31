# Research: Vet Clinic Queue Management System

**Feature**: `001-vet-clinic-queue` | **Date**: 2026-12-30 | **Plan**: [plan.md](./plan.md)

All Technical Context unknowns are resolved below. Spec-level clarifications (visit reason
list, occupied-room warning, manual no-show, pet-name-only display, indefinite retention)
were settled in `/speckit-clarify` and recorded in `spec.md`.

## R1. Application architecture

- **Decision**: One self-hosted Node.js process on the clinic LAN serving a REST API, an SSE
  change stream, and one built React SPA (four routed views: kiosk, display, staff, admin)
  backed by a single SQLite file.
- **Rationale**: Matches the spec's standalone, single-clinic, single-location assumption;
  no internet at runtime; one process to install, back up, and update; every screen is a
  browser pointed at the server, so touch monitors need no installed software.
- **Alternatives considered**: Cloud SaaS (rejected — internet dependency, recurring cost,
  data leaves clinic); Electron/native kiosk apps (rejected — distribution and update burden
  per screen, no benefit over browser kiosk mode); separate frontend/backend hosts (rejected
  — CORS, two deployments for one clinic).

## R2. Server framework and runtime

- **Decision**: Node.js 26.13 + TypeScript 7.1 + Fastify 5.12 with `@fastify/static` and
  `@fastify/cookie`.
- **Rationale**: Fastify has fast schema-free routing, first-class `inject()` testing
  without a listening socket, and built-in JSON body parsing/validation hooks; only three
  runtime packages. Node 26 is installed and current LTS-era on the target machine.
- **Alternatives considered**: Express 5 (slower, weaker built-in validation/testing
  ergonomics); Python FastAPI (viable, but splits the repo into two language toolchains);
  ASP.NET Core (dotnet not installed on the target).

## R3. Real-time synchronization

- **Decision**: Server-Sent Events on `GET /api/events`. Each event carries a monotonically
  increasing `revision`; clients subscribe with native `EventSource` and refetch their
  role-appropriate snapshot on each `revision`/`change` notification, debounced 100 ms.
  `EventSource` reconnects automatically; the first event after any (re)connect carries the
  current revision, which forces a fresh snapshot fetch and full resync.
- **Rationale**: Updates are one-way (server to screens); SSE needs no extra library, works
  through the same cookie/HTTP stack, and auto-reconnect plus refetch-on-revision removes
  the need for event replay or missed-event handling. A 150-ticket/day snapshot is small
  (tens of KB), so refetching is simpler and more robust than deltas.
- **Alternatives considered**: WebSockets (bidirectional unused, needs a library and custom
  reconnect); polling every 1-2 s (meets 2 s target but wastes requests and adds latency);
  delta event streams (missed-event/replay complexity with no benefit at this scale).

## R4. Storage engine

- **Decision**: SQLite through Node's built-in `node:sqlite` (`DatabaseSync`) in WAL mode,
  `synchronous = FULL`, single file `data/vetq.db`, numbered SQL migrations, no ORM.
- **Rationale**: Zero native build steps (verified `node:sqlite` works on Node 26.13 with no
  flags or warnings), zero database server to administer, transactions for atomic call-next
  and ticket numbering, SQL is plenty for reports over ~55k tickets/year. WAL + FULL
  survives process crashes and power loss.
- **Alternatives considered**: PostgreSQL 18 (available on the machine but adds a service,
  backups, and credentials for a single-clinic workload); `better-sqlite3` (native module,
  redundant since `node:sqlite` ships with Node); JSON file storage (no transactions, poor
  reporting).

## R5. Frontend stack and styling

- **Decision**: React 19.3 + Vite 8.4 + TypeScript, plain CSS with custom properties and
  container/media queries. No router library (path switch on `location.pathname`), no state
  library (small per-view hooks), no CSS framework.
- **Rationale**: Four small views in one SPA; React gives component testability with
  Testing Library; plain CSS keeps full control over orientation layouts, WCAG AA contrast
  tokens, and 48 px touch sizing without fighting a utility framework.
- **Alternatives considered**: Next.js (SSR unused, extra runtime and build complexity);
  Vue/Svelte (equivalent capability, no reason to add another ecosystem alongside
  TypeScript/Vite); Tailwind (extra build layer for a small token-based stylesheet).

## R6. Orientation and touch design system

- **Decision**: A shared token set in `theme.css` (colors, type scale with `clamp()`, spacing,
  minimum control size 48 px) and a `useOrientation()` hook (`matchMedia('(orientation:
  portrait)')`). Each view has explicit portrait and landscape layouts using CSS grid
  templates and container queries; shared `TouchButton` enforces the minimum target. Text
  and controls scale with viewport units so 1080x1920 portrait and 1920x1080 landscape both
  fill the screen without clipping. Public-display type sizes target legibility at 3 m.
  Staff and admin screens share the token set and `TouchButton` min-size rule, are
  keyboard-operable with visible focus and programmatic labels, respect
  `prefers-reduced-motion`, and are responsive down to tablet widths; the dual-orientation
  rule stays scoped to kiosk and display (FR-026).
- **Rationale**: Satisfies FR-025/FR-026/SC-005/SC-006 directly; orientation changes while a
  session is in progress only re-layout CSS, preserving component state (US5 scenario 2).
- **Alternatives considered**: Separate portrait/landscape builds (duplicated UI, state loss
  on rotation); CSS transforms to rotate a landscape design (unusable touch coordinates and
  text rendering).

## R7. Audio announcements

- **Decision**: The `/display` page plays a Web Audio chime and speaks "Ticket N, Room X"
  once for each call or recall. `npm run display` launches Chrome/Edge with
  `--autoplay-policy=no-user-gesture-required` so no user gesture is required; in a normal
  tab the call is held and replayed after the first gesture if the browser blocks audio.
  Speech comes from server-side Kokoro-82M TTS (`kokoro-js`,
  `onnx-community/Kokoro-82M-v1.0-ONNX`, q8 CPU, default voice `af_heart`, overridable via
  `KOKORO_VOICE`): `GET /api/public/announcements/{number}` synthesizes and caches WAV audio
  for a called ticket's code and current room, and the display plays it; if the local model
  is not installed or synthesis fails, the display falls back to browser `SpeechSynthesis`. The
  display watches the `called` list ordered by `calledAt`: an entry whose `calledAt` is newer
  than the last announced timestamp triggers one chime + utterance; a recall updates
  `calledAt`, so it re-announces and moves to the top. Announcements play by default with no
  enable button: for an unattended display Chromium is launched with
  `--autoplay-policy=no-user-gesture-required`, and in a normal browser the first
  pointer/key gesture on the page unlocks audio as a fallback (a blocked call is held and
  replayed once unlocked). Mute is configured server-side via `announcements_enabled` in
  clinic settings; the display has no local mute control. Pet and owner names are never
  spoken. A visible badge shows "Audio muted" or "Audio unavailable" whenever announcements
  are muted, server-disabled, or no speech voice exists; the chime still plays when only
  speech is unavailable (FR-023).
- **Rationale**: Kokoro gives consistent, natural clinic-wide announcements without
  internet access; the model (~90 MB q8) is downloaded once by `npm run setup-tts` into
  `data/models/` and runs on CPU. The display PC's speakers remain the announcement device
  (FR-023). Time-based trigger from `calledAt` means announcements survive display reconnect
  without replaying old calls. Browser speech synthesis remains the fallback when the model
  is absent.
- **Alternatives considered**: Server-side TTS generating audio files (adds dependency and
  latency); pre-recorded clips (cannot say arbitrary room names without a voice library).

## R8. Staff authentication and roles

- **Decision**: Local accounts stored in `users`; passwords hashed with `node:crypto` scrypt
  (random 16-byte salt, stored with parameters). Sessions are random 32-byte tokens; only
  their SHA-256 is stored in `sessions`; cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`,
  12-hour absolute expiry refreshed on activity. Failed logins are throttled (per username +
  IP, 5 failures per 15 minutes → 429). First administrator is created by the
  `scripts/create-admin.ts` CLI; further accounts are managed from `/admin`. Roles:
  `receptionist`, `clinical`, `admin` with the permission matrix in
  [contracts/rest-api.md](./contracts/rest-api.md).
- **Rationale**: FR-010 and constitution principle IV; no external identity provider exists
  in a standalone clinic LAN app; scrypt and `node:crypto` avoid extra dependencies.
- **Alternatives considered**: OAuth/SSO (no identity provider in scope); JWT in
  localStorage (worse XSS exposure than HttpOnly cookies); plaintext/shared PIN (fails the
  constitution's security boundary rule).

## R9. Concurrency, ticket numbering, and call-next claiming

- **Decision**: All mutating operations run in SQLite `BEGIN IMMEDIATE` transactions in the
  single server process. `ticket_prefix_counter(day, prefix, last_number)` allocates each
  ticket's visit-reason code (`G01`, `C02`) and `ticket_counter(day, last_number)` keeps an
  internal daily ordering sequence, inserted in the same transaction with
  `UNIQUE(day, code)` and `UNIQUE(day, number)`. `POST /api/queue/call-next`
  selects the first waiting ticket in queue order inside the transaction and updates it to
  `called` — so two simultaneous staff calls can never claim the same ticket. The occupied
  room check reads the room's other called/in-service tickets (excluding the ticket being
  transferred) inside the same transaction; without `confirmOccupied: true` it aborts with
  `409 ROOM_OCCUPIED`. Kiosk submission duplicate protection is handled by request keys in
  R17.
- **Rationale**: FR-003, FR-012, FR-016, FR-018; a single writer serialized by SQLite is
  simpler and sufficient for one clinic and removes any distributed locking.
- **Alternatives considered**: Client-side numbering (races across kiosks); advisory locks in
  the app layer (unneeded with `BEGIN IMMEDIATE`); separate numbering service (overkill).

## R10. Queue ordering rules

- **Decision**: Order waiting tickets by the tuple
  `(urgent_rank, appointment_rank, arrival_seq)` where `urgent_rank = 0` for urgent and `1`
  for standard; `appointment_rank = 0` for appointment tickets and `1` otherwise, but only
  when the clinic setting `appointments_before_walkins` is true and the ticket is standard
  priority; `arrival_seq` is a monotonic clinic-wide sequence assigned at creation and never
  changed. Consequence: urgent tickets always precede standard tickets and are FIFO among
  themselves (FR-015); with the default setting, standard appointment tickets precede
  standard walk-ins and are FIFO by arrival; returned tickets (from skipped, no-show, hold)
  keep their original `arrival_seq` and priority (Assumptions; FR-014/FR-019).
- **Rationale**: One deterministic comparator used by every query, the staff console, and
  the display; no floating sort positions to maintain.
- **Alternatives considered**: Priority integer edited by staff (ambiguous ties); moving a
  returning ticket to the back of the line (contradicts the spec assumption that it rejoins
  at its original arrival position).
- **Default chosen for the open config item**: `appointments_before_walkins = true` out of
  the box (configurable in `/admin`, FR-021).

## R11. Estimated wait and queue position

- **Decision**: Position = 1 + count of waiting tickets ordered before this ticket. Estimated
  wait: `avg_service` = mean of `(completed_at - service_started_at)` over the last 20
  completed tickets (or 15 minutes when fewer than 3 samples); `effective_ahead =
  ceil(position_ahead / max(1, active_rooms))`; `estimate = effective_ahead * avg_service`;
  displayed as a rounded 5-minute range `[floor(0.75x/5)*5, ceil(1.25x/5)*5]` (0-0 when the
  ticket is next). The rounding adds at most 5 minutes per bound, so the range width never
  exceeds 50% of its midpoint plus 10 minutes (FR-004, SC-010). Position and wait are
  recomputed on every snapshot fetch, and the kiosk ticket-issued screen and "Check my
  ticket" view refetch on each SSE `change`, satisfying the 2-second refresh bound.
- **Rationale**: Simple, explainable, self-tuning with clinic throughput; no per-room
  forecasting needed at this scale.
- **Alternatives considered**: Static fixed estimate (wrong on busy days); historical
  time-of-day model (data volume at 150/day does not support it and spec only asks for an
  approximate range).

## R12. Clinic day, numbering reset, and end-of-day archival

- **Decision**: A clinic day is the calendar date `YYYY-MM-DD` in the configured clinic
  timezone (`CLINIC_TZ`). Ticket code sequences reset per visit reason per day because
  `ticket_prefix_counter` is keyed by `(day, prefix)`; the first ticket for a reason on a new
  day starts at 01. An archive sweep (on startup and hourly)
  sets `archived_at` on any ticket from a previous day whose status is waiting, called,
  in_service, or on_hold — the FR-030 "unfinished" set — excluding it from the active queue
  while keeping it in history and reports. Completed, skipped, no-show, and cancelled are
  resolved for reporting (FR-027); skipped and no-show remain returnable while same-day
  operations continue. There is no carry-over into the next day.
- **Rationale**: FR-003, FR-027, FR-030, edge case "last tickets of the day"; avoids
  depending on an exact closing-time job firing.
- **Alternatives considered**: Reset at midnight UTC (wrong local day boundary); reset on
  first ticket after operating-hours close (fragile when staff work late); manual day reset
  button (adds staff burden not in the spec).

## R13. Reports, CSV export, and audit log

- **Decision**: Reports are SQL aggregates over `tickets` and `ticket_events`: daily summary
  (issued, completed, skipped, no-show, cancelled, unfinished — status waiting, called,
  in_service, or on_hold at day end, archived or not — average wait from creation to first
  call, average service from start to complete, by room and by hour) and a date-range
  summary where both from and to clinic-local dates are inclusive. CSV export streams all
  ticket rows for the range with the FR-028 columns, RFC 4180 quoting, and a UTF-8 BOM for
  spreadsheet compatibility. The audit log is a separate append-only table guarded by
  `BEFORE UPDATE`/`BEFORE DELETE` triggers that abort; every staff and admin mutation,
  including ticket-history deletion, writes an audit entry in the same transaction as the
  change. Query performance is asserted in integration tests against a seeded 55,000-ticket
  dataset: daily summary, 12-month summary, and 12-month CSV each under 2 s (SC-011).
- **Rationale**: FR-027, FR-028, FR-031, SC-007, SC-011, SC-012 (reconciliation is direct
  because the report and export are generated from the same rows the audit log records);
  constitution IV.
- **Alternatives considered**: Precomputed daily summary table (stale-state risk, not needed
  at this volume); removable audit rows (violates append-only accountability).

## R14. Retention, deletion, and backups

- **Decision**: No scheduled deletion or anonymization exists (clarified FR-032: indefinite
  retention). Administrators can delete a single ticket or purge tickets before a date from
  `/admin`; both require an explicit confirmation step, remove the ticket and its
  `ticket_events`, leave `audit_log` entries intact (including an entry describing the
  deletion), and are restricted to the `admin` role. A copy of the SQLite file is written to
  `data/backups/vetq-YYYY-MM-DD.db` at startup and every 24 h (replacing the same-day copy),
  keeping the most recent 14 copies (FR-033). The restore procedure is documented in
  `README.md`: stop the server, replace `data/vetq.db` with the chosen backup, delete any
  `vetq.db-wal`/`vetq.db-shm` files, start the server, and verify tickets and settings
  (SC-013). The integration test performs exactly this sequence against a temp data dir.
- **Rationale**: FR-032, FR-033, SC-013 plus constitution principle IV (data loss prevention).
  14 backups cover two weeks of daily-operation mishaps at negligible disk cost.
- **Alternatives considered**: Automatic 12-month anonymization (explicitly rejected by user
  clarification); `VACUUM`/shred after delete (not required; backup copies age out).

## R15. Failure handling and resync

- **Decision**: All queue state lives in SQLite; no in-memory state is authoritative. The
  SSE hub is in-memory only and is rebuilt on reconnect. Clients show a visible "Reconnecting"
  banner when the SSE stream drops and keep their last snapshot on screen read-only until a
  fresh `revision` arrives. A `meta` row `revision` is incremented in every mutating
  transaction and broadcast after commit, so reconnect and post-restart refresh always see
  the latest state. The signed-in session cookie and the SQLite file are the only required
  client/server state.
- **Rationale**: FR-029, SC-003, SC-009 (screen or server restart, up to 5-minute
  interruption, full resync, no lost tickets).
- **Alternatives considered**: Client-side offline queueing of actions (risk of conflicting
  ticket numbers/claims, not needed because screens are read/write only while connected).

## R16. Testing approach

- **Decision**: Vitest unit tests for pure domain modules (`ordering`, `lifecycle`,
  `wait-estimate`, validation) with table-driven cases. Vitest + Fastify `inject`
  integration tests with a temporary SQLite file per file (migrations + seed rooms/reasons/
  users), covering every REST contract, permission matrix, concurrency via `Promise.all`,
  SSE event delivery, report reconciliation, and audit triggers. Playwright E2E with
  fixtures starting a server on an ephemeral port/temp DB, projects for 1920x1080 landscape
  and 1080x1920 portrait, two browser contexts for simultaneous staff calls, and
  `context.setOffline(true/false)` for network-interruption resync. Component tests with
  Testing Library + jsdom for kiosk flows, orientation hook, and `TouchButton` sizing.
  Additional coverage mandated by the spec review: idempotent kiosk submission with the same
  and different request keys (FR-002); kiosk status lookup never exposes names (FR-004,
  FR-024); wait-range width and 2-second refresh (SC-010); 12-month report/export timing on
  55,000 seeded tickets (SC-011); audit reconciliation and deletion audit entry (SC-012);
  backup cadence and full restore recovery (SC-013); last-admin/last-room/last-reason
  rejection (FR-021); recall re-announcement and display top (FR-014, FR-023); occupied-room
  warning on transfer (FR-018); staff screen keyboard/focus checks (FR-026).
- **Rationale**: Constitution III (test-first, non-trivial logic covered); each test traces
  to FR/SC ids so `tasks.md` can order tests before code per story.
- **Alternatives considered**: Only E2E (slow, weak edge-case coverage); only integration
  (cannot verify layout/orientation/touch targets).

## R17. Idempotent kiosk ticket submission

- **Decision**: `POST /api/kiosk/tickets` requires a client-generated `requestId` (UUID v4
  created when the visitor starts the confirmation step and reused on retry or double-tap).
  Inside the same `BEGIN IMMEDIATE` transaction as ticket creation, the request id is
  inserted into `kiosk_requests(request_id PK, ticket_id, created_at)`; a repeated
  `requestId` returns the ticket it already created (`200` with the current position and
  wait) instead of issuing a new ticket. Request rows older than 24 hours are pruned by the
  hourly sweep. Appointment check-in is not keyed: a second check-in is rejected with
  `409 APPOINTMENT_ALREADY_CHECKED_IN` as FR-005 requires.
- **Rationale**: FR-002 idempotency and edge case "double-tap or retried request issues at
  most one ticket"; piggybacking on the existing transaction avoids a separate lock.
- **Alternatives considered**: Client-side button disabling only (fails on network retries
  and double taps after a slow response); unique constraint on (day, petName, ownerName,
  reason) (wrongly blocks legitimate duplicates from the same owner).

## R18. First-run defaults and last-active guards

- **Decision**: Migration `001_init.sql` seeds one active room/counter ("Room 1") and the
  default visit reasons (Consultation, Vaccination, Grooming, Check-up, Other), and the
  clinic timezone from `CLINIC_TZ` or the server timezone. The first administrator is created
  with `npm run create-admin` (non-interactive flags supported for tests); no web setup
  wizard. Deactivating or deleting the last active administrator, room/counter, or visit
  reason is rejected with `409 LAST_ADMIN`, `409 LAST_ROOM`, or `409 LAST_REASON`.
- **Rationale**: FR-021 first-start setup, FR-010/FR-006 minimum-active-set guarantees;
  seeded defaults make the system usable immediately after creating one admin.
- **Alternatives considered**: Browser onboarding wizard (extra first-run state and auth
  gap before any admin exists); empty database requiring manual seeding (kiosk and queue
  unusable until an admin configures everything).

## R19. Kiosk "Check my ticket" lookup

- **Decision**: Public `GET /api/kiosk/tickets/{number}` returns today's ticket (clinic-local
  day) as `{ number, status, position, estimatedWait, roomName }` — `position` and
  `estimatedWait` only while waiting; `roomName` only while called or in service; never pet
  or owner names, visit reason, or ticket id. Unknown number → `404 TICKET_NOT_FOUND`. The
  kiosk home screen has a "Check my ticket" action that opens a numeric keypad, calls this
  endpoint, and refreshes the view on every SSE `change` (SC-010). The kiosk ticket-issued
  screen keeps the same subscription so its displayed position/wait update live.
- **Rationale**: FR-004, FR-024; the number-only response keeps the public kiosk from
  exposing names (a visitor knowing a ticket number learns only status/position/room).
- **Alternatives considered**: Adding names to the lookup (privacy leak — anyone could guess
  numbers); requiring a check-in code per ticket (extra friction, not in the spec).

## Unknowns resolved

All Technical Context entries are concrete; no `NEEDS CLARIFICATION` remains. The three
low-impact items left open by `/speckit-clarify` are settled here: default appointment
ordering (`appointments_before_walkins = true`, R10), position of held tickets on return
(original `arrival_seq`, R10), and expected screen scale (up to 5 kiosk/display screens and
10 staff devices, Performance Goals).

Re-planned after the 2026-12-30 spec review pass (FR-001–FR-033, SC-001–SC-013): R6 (staff
screen scope), R7 (announcement once per call/recall and muted/unavailable badge), R9/R17
(idempotent kiosk submission), R11 (wait-range bound, live refresh), R12 (unfinished set),
R13 (inclusive ranges, SC-011, SC-012), R14 (backup restore runbook, SC-013), R16 (new
test coverage), R18 (first-run defaults and guards), R19 (kiosk status lookup) reflect the
new requirements; no new dependencies or architecture changes were introduced.
