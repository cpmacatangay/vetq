---
description: "Task list for Vet Clinic Queue Management System implementation"
---

# Tasks: Vet Clinic Queue Management System

**Input**: Design documents from `/specs/001-vet-clinic-queue/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: REQUIRED — the project constitution (III. Test-First Verification, NON-NEGOTIABLE)
mandates automated tests written and observed failing before implementation for all
non-trivial logic. Test tasks appear first in every phase.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

Web application per `plan.md`: `server/` (Fastify + SQLite + domain), `client/` (React SPA),
`e2e/` (Playwright), root workspace files (`package.json`, `README.md`). Paths below are
relative to the repository root.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and basic structure

- [x] T001 Create root npm workspace manifest with scripts (build, start, dev, test, test:e2e, create-admin) in `package.json` and `.gitignore`
- [x] T002 [P] Create server workspace manifest and TypeScript config with pinned dependencies in `server/package.json`, `server/tsconfig.json`
- [x] T003 [P] Create client workspace manifest, TypeScript and Vite config in `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html`
- [x] T004 [P] Configure Vitest for server and client (jsdom + Testing Library setup) in `server/vitest.config.ts`, `client/vitest.config.ts`, `client/tests/setup.ts`
- [x] T005 [P] Configure Playwright with landscape 1920x1080 and portrait 1080x1920 projects plus server/temp-DB fixture scaffold in `e2e/playwright.config.ts`, `e2e/fixtures.ts`
- [x] T006 [P] Create server configuration loader (PORT, DATA_DIR, CLINIC_TZ, session/cookie settings) with unit test in `server/src/config.ts`, `server/tests/unit/config.test.ts`
- [x] T007 [P] Create design tokens and global styles (contrast tokens, 48 px touch minimum, fluid type via clamp, reduced-motion overrides) in `client/src/theme.css`, `client/src/app.css`
- [x] T008 [P] Scaffold server entry point and health/bootstrap stub in `server/src/index.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [x] T009 Write failing unit tests for database connection, ordered migration application, and seed defaults (Room 1, default visit reasons, settings) in `server/tests/unit/db.test.ts`
- [x] T010 Implement SQLite connection (WAL, synchronous=FULL), `BEGIN IMMEDIATE` transaction helper, and numbered migration runner in `server/src/db.ts`
- [x] T011 [P] Create core schema migration citing `data-model.md` `users.id`, `users.username`, `users.display_name`, `users.role`, `users.password_hash`, `users.active`, `users.created_at`, `sessions.token_hash`, `sessions.user_id`, `sessions.created_at`, `sessions.expires_at`, `rooms.id`, `rooms.name`, `rooms.type`, `rooms.active`, `rooms.sort_order`, `rooms.created_at`, `visit_reasons.id`, `visit_reasons.name`, `visit_reasons.active`, `visit_reasons.sort_order`, `visit_reasons.created_at`, `clinic_settings.key`, `clinic_settings.value`, `meta.revision` in `server/src/migrations/001_core.sql`
- [x] T012 [P] Create ticket schema migration citing `data-model.md` `appointments.id`, `appointments.code`, `appointments.scheduled_at`, `appointments.phone`, `appointments.pet_name`, `appointments.owner_name`, `appointments.visit_reason_id`, `appointments.status`, `appointments.ticket_id`, `appointments.created_at`, `tickets.id`, `tickets.day`, `tickets.number`, `tickets.type`, `tickets.priority`, `tickets.urgent_reason`, `tickets.visit_reason`, `tickets.pet_name`, `tickets.owner_name`, `tickets.status`, `tickets.room_id`, `tickets.appointment_id`, `tickets.arrival_seq`, `tickets.created_at`, `tickets.called_at`, `tickets.service_started_at`, `tickets.completed_at`, `tickets.recall_count`, `tickets.archived_at`, `tickets.updated_at`, `kiosk_requests.request_id`, `kiosk_requests.ticket_id`, `kiosk_requests.created_at`, `ticket_counter.day`, `ticket_counter.last_number`, `ticket_events.id`, `ticket_events.ticket_id`, `ticket_events.action`, `ticket_events.from_status`, `ticket_events.to_status`, `ticket_events.room_id`, `ticket_events.actor_user_id`, `ticket_events.note`, `ticket_events.created_at`, `audit_log.id`, `audit_log.actor_user_id`, `audit_log.action`, `audit_log.entity_type`, `audit_log.entity_id`, `audit_log.details`, `audit_log.created_at` (with indexes and append-only audit triggers) in `server/src/migrations/002_tickets.sql`
- [x] T013 Create seed migration for default room, default visit reasons, and settings defaults citing `data-model.md` `clinic_settings.key`, `clinic_settings.value` (R18) in `server/src/migrations/003_seed.sql`
- [x] T014 Write failing integration tests for app skeleton (error envelope shape, `400 VALIDATION_ERROR` details, SPA routes `/kiosk` `/display` `/staff` `/admin` `/login`, unknown `/api/*` 404) in `server/tests/integration/app.test.ts`
- [x] T015 Implement Fastify app factory with cookie plugin, JSON parsing, centralized error envelope and validation error formatting in `server/src/app.ts`, `server/src/middleware/validate.ts`
- [x] T016 Write failing unit tests for shared validation helpers per `data-model.md` validation rules (names, appointment codes, phone digits, UUID request ids, ranges) in `server/tests/unit/validation.test.ts`
- [x] T017 Implement shared validation helpers in `server/src/validation.ts`
- [x] T018 Write failing integration tests for the audit writer and append-only triggers (`UPDATE`/`DELETE` on `audit_log` abort) in `server/tests/integration/audit.test.ts`
- [x] T019 Implement same-transaction audit writer and `meta.revision` bump helper citing `data-model.md` `audit_log.action`, `audit_log.entity_type`, `audit_log.entity_id`, `audit_log.details`, `meta.revision` in `server/src/services/audit.ts`, `server/src/services/revision.ts`
- [x] T020 Write failing integration tests for SSE `/api/events` (headers, initial `revision` event, `change` broadcast after committed mutation, heartbeat, retry hint) in `server/tests/integration/sse.test.ts`
- [x] T021 Implement SSE route and in-memory broadcast hub triggered after transaction commit in `server/src/routes/events.ts`, `server/src/services/revision-hub.ts`
- [x] T022 Write failing integration tests for staff auth (login/logout/me, cookie attributes, 401/403 paths, failed-login throttle, session expiry, scrypt hash, first-admin CLI) in `server/tests/integration/auth.test.ts`
- [x] T023 Implement password hashing (scrypt), session service (12-hour idle expiry refreshed on activity), and auth/role middleware in `server/src/services/auth.ts`, `server/src/middleware/auth.ts`
- [x] T024 Implement auth routes and first-administrator CLI in `server/src/routes/auth.ts`, `server/scripts/create-admin.ts`
- [x] T025 Write failing unit tests for the queue ordering comparator (urgent FIFO, appointment-first toggle, arrival tie-break, immutable `arrival_seq` on returns) in `server/tests/unit/ordering.test.ts`
- [x] T026 Implement queue ordering comparator in `server/src/domain/ordering.ts`
- [x] T027 [P] Write failing component tests for shared client primitives (fetch error handling, live revision hook with 100 ms debounce and read-only reconnecting state, `TouchButton` 48 px minimum, formatting) in `client/tests/shared.test.tsx`
- [x] T028 Implement client fetch API wrapper, live revision hook, `TouchButton`, formatting helpers in `client/src/api.ts`, `client/src/shared/useLiveRevision.ts`, `client/src/shared/TouchButton.tsx`, `client/src/shared/format.ts`
- [x] T029 Implement app shell route switch with placeholders for `/kiosk`, `/display`, `/staff`, `/admin`, `/login` in `client/src/main.tsx`, `client/src/App.tsx`
- [x] T030 [P] Write failing integration tests for the public rate-limit middleware (60 requests/min/IP returns `429 RATE_LIMITED`, per-IP isolation, window reset) against a minimal Fastify test app in `server/tests/integration/rate-limit.test.ts`
- [x] T031 Implement public rate-limit middleware and register it for `/api/kiosk/*` and `/api/public/*` paths in `server/src/middleware/rate-limit.ts`, `server/src/app.ts`

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 3: User Story 1 - Walk-in visitor takes a ticket (Priority: P1) 🎯 MVP

**Goal**: A visitor takes a numbered ticket at the kiosk in at most 3 taps (plus on-screen keyboard name entry), sees position and estimated wait, and can check status later; duplicate submissions issue one ticket.

**Independent Test**: From an idle kiosk, a first-time visitor obtains a ticket in at most 3 taps and sees number, position, and wait range; repeating or retrying issues a new unique number or the same ticket for the same request id; "Check my ticket" shows status with no names.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [x] T032 [P] [US1] Write failing unit tests for position and estimated wait (formula, rounding, SC-010 width bound, 15-minute default with <3 samples, 0 for next) in `server/tests/unit/wait-estimate.test.ts`
- [x] T033 [US1] Write failing integration tests for kiosk endpoints (bootstrap active reasons; ticket creation validating `data-model.md` `tickets.visit_reason`, `tickets.pet_name`, `tickets.owner_name` with no contact fields required; sequential `tickets.number` via `ticket_counter.last_number` resetting per clinic-local day; concurrent kiosk submissions unique; `requestId` idempotency per `kiosk_requests.request_id`; public status lookup fields/404) in `server/tests/integration/kiosk.test.ts`
- [x] T034 [P] [US1] Write failing component tests for kiosk walk-in flow (home primary action, reason list, on-screen keyboard names, 3 taps outside keyboard, cancel and 60-second idle reset, ticket-issued live position/wait, Check my ticket keypad showing no names) in `client/tests/kiosk.test.tsx`
- [x] T035 [P] [US1] Write failing Playwright E2E for walk-in ticketing (3-tap flow, SC-001 timing proxy, double-submit issues one ticket, idle reset, Check my ticket live update within 2 s per SC-010) in `e2e/kiosk.spec.ts`

### Implementation for User Story 1

- [x] T036 [US1] Implement position and estimated wait computation in `server/src/domain/wait-estimate.ts` (make T032 pass)
- [x] T037 [US1] Implement ticket numbering, creation, idempotency, and public status lookup services citing `data-model.md` `tickets.*`, `ticket_counter.day`, `ticket_counter.last_number`, `kiosk_requests.request_id`, `kiosk_requests.ticket_id` in `server/src/services/tickets.ts`
- [x] T038 [US1] Implement kiosk routes `/api/kiosk/bootstrap`, `POST /api/kiosk/tickets`, `GET /api/kiosk/tickets/{number}` in `server/src/routes/kiosk.ts`
- [x] T039 [US1] Implement kiosk app, walk-in flow, ticket-issued live screen, and Check my ticket keypad in `client/src/kiosk/KioskApp.tsx`, `client/src/kiosk/WalkInFlow.tsx`, `client/src/kiosk/TicketIssued.tsx`, `client/src/kiosk/CheckTicket.tsx`
- [x] T040 [US1] Implement 60-second idle reset hook and cancel/back handling in `client/src/kiosk/useIdleReset.ts`
- [x] T041 [US1] Implement on-screen keyboard component and per-attempt requestId generation in `client/src/kiosk/OnScreenKeyboard.tsx`, `client/src/kiosk/requestId.ts`
- [x] T042 [US1] Wire `/kiosk` route in `client/src/main.tsx` with setup-incomplete and server-unreachable messages in `client/src/kiosk/KioskApp.tsx`
- [x] T043 [US1] Run and fix `e2e/kiosk.spec.ts` and US1 integration/component tests; validate US1 checkpoint

**Checkpoint**: At this point, User Story 1 should be fully functional and testable independently

---

## Phase 4: User Story 2 - Staff calls the next visitor (Priority: P1)

**Goal**: Signed-in staff see the ordered queue, call the next ticket to a room/counter (with occupied-room warning), and drive the ticket lifecycle (start, complete, recall, skip, no-show, hold, return, cancel) with history and audit records.

**Independent Test**: With tickets waiting, a signed-in staff member calls the next ticket to a room in at most 2 actions; the ticket leaves the waiting list and shows as "called"; subsequent actions follow the lifecycle table and role permissions; two simultaneous call-next clicks claim exactly one ticket.

### Tests for User Story 2 ⚠️

- [x] T044 [P] [US2] Write failing unit tests for lifecycle transitions and role permissions (call, recall, start, complete, skip, no-show, hold, return, cancel; invalid transitions rejected) in `server/tests/unit/lifecycle.test.ts`
- [x] T045 [US2] Write failing integration tests for staff queue endpoints (`/api/queue` snapshot/order, console walk-in add, atomic concurrent call-next, occupied-room 409/`confirmOccupied`, recall refresh/count, status actions, return position, cancel roles, day history + events, audit entries, role 403 matrix) in `server/tests/integration/queue.test.ts`
- [x] T046 [P] [US2] Write failing component tests for staff login and queue console (ordered board, add-walk-in form, call-next room picker with occupied warning, lifecycle actions, role-gated controls, ticket detail events) in `client/tests/staff-queue.test.tsx`
- [x] T047 [US2] Write failing Playwright E2E for staff call-next lifecycle, console add-walk-in, concurrent two-context call, and role differences in `e2e/staff-queue.spec.ts`

### Implementation for User Story 2

- [x] T048 [US2] Implement ticket lifecycle state machine and permission checks in `server/src/domain/lifecycle.ts` (make T044 pass)
- [x] T049 [US2] Implement queue snapshot (including each room's `activeTickets` list per `contracts/rest-api.md`), staff add-walk-in ticket creation, and staff ticket actions (callNext, recall, start, complete, skip, noShow, hold, return, cancel) with `ticket_events` and audit entries citing `data-model.md` `tickets.status`, `tickets.room_id`, `tickets.called_at`, `tickets.service_started_at`, `tickets.completed_at`, `tickets.recall_count`, `tickets.updated_at`, `ticket_events.action`, `ticket_events.from_status`, `ticket_events.to_status`, `ticket_events.room_id`, `ticket_events.actor_user_id`, `ticket_events.note` in `server/src/services/queue.ts`
- [x] T050 [US2] Implement staff queue and ticket REST routes in `server/src/routes/queue.ts`
- [x] T051 [US2] Implement staff sign-in page and session guard in `client/src/staff/Login.tsx`, `client/src/staff/useSession.ts`
- [x] T052 [US2] Implement live queue board, staff add-walk-in form (visit reason list, pet name, owner name), call-next room picker, and occupied-room confirmation dialog (listing the room's `activeTickets`) in `client/src/staff/QueueBoard.tsx`, `client/src/staff/AddWalkInForm.tsx`, `client/src/staff/OccupiedRoomDialog.tsx`
- [x] T053 [US2] Implement ticket detail panel with lifecycle actions, role gating, event history, and `/staff` route wiring in `client/src/staff/TicketDetail.tsx`, `client/src/staff/StaffApp.tsx`, `client/src/main.tsx`
- [x] T054 [US2] Implement day ticket history list in `client/src/staff/History.tsx`
- [x] T055 [US2] Run and fix `e2e/staff-queue.spec.ts` and US2 integration/component tests; validate US2 checkpoint

**Checkpoint**: User Stories 1 AND 2 should both work independently (MVP complete)

---

## Phase 5: User Story 3 - Public now-serving display with audio calls (Priority: P2)

**Goal**: A public screen shows up to 5 most recent calls (newest first) and 5 next tickets with pet name only, and announces each call/recall once with a chime and spoken ticket number and room, showing a muted/unavailable badge when audio cannot play.

**Independent Test**: Calling a ticket from the staff console updates the public display within 2 seconds and plays one chime + announcement; a recall re-announces once and moves the ticket to the top; owner names never appear.

### Tests for User Story 3 ⚠️

- [x] T056 [P] [US3] Write failing integration tests for `GET /api/public/board` (5 called newest by `calledAt`, 5 next in queue order, only `number`/`petName`/`roomName` exposed, `announcementsEnabled` flag, recall moves top) in `server/tests/integration/public.test.ts`
- [x] T057 [P] [US3] Write failing component tests for display app and audio announcer (one announcement per newer `calledAt`, recall re-announce once, English room-only utterance, muted/unavailable/server-disabled badges, 5+5 lists) in `client/tests/display.test.tsx`
- [x] T058 [US3] Write failing Playwright E2E for display (update within 2 s, announcement trigger count via stubbed speech synthesis, recall once, muted badge when announcements disabled, privacy text scan) in `e2e/display.spec.ts`

### Implementation for User Story 3

- [x] T059 [US3] Implement public board endpoint in `server/src/routes/public.ts`
- [x] T060 [US3] Implement `AudioAnnouncer` (Web Audio chime, SpeechSynthesis one-shot per newer calledAt, announcementsEnabled, localStorage preference, enable-sound gesture, muted/unavailable badge) in `client/src/display/AudioAnnouncer.tsx`
- [x] T061 [US3] Implement display screen with now-serving and next-up lists and enable-sound control in `client/src/display/DisplayApp.tsx`, `client/src/display/NowServing.tsx`, `client/src/display/NextUp.tsx`
- [x] T062 [US3] Wire `/display` route in `client/src/main.tsx`; run and fix `e2e/display.spec.ts` and US3 tests; validate US3 checkpoint

**Checkpoint**: User Stories 1–3 verified independently

---

## Phase 6: User Story 4 - Priority handling and appointment check-in (Priority: P2)

**Goal**: Staff can mark waiting tickets urgent (and reset to standard); appointments are created, cancelled, marked no-show, and checked in at the kiosk by code or registered phone; admins manage rooms, visit reasons, users, and settings with last-active guards.

**Independent Test**: Marking a ticket urgent moves it ahead of standard tickets while keeping urgent FIFO; appointment check-in by code or phone issues an appointment ticket ordered by policy (default appointments first); a second check-in is rejected; admin deactivation of the last active admin/room/reason is rejected.

### Tests for User Story 4 ⚠️

- [x] T063 [P] [US4] Write failing integration tests for priority actions (`/api/tickets/{id}/priority`: urgent requires reason, standard clears it, waiting-only, ordering effect incl. FIFO among urgent) in `server/tests/integration/priority.test.ts`
- [x] T064 [P] [US4] Write failing integration tests for appointments (staff create/validate unique uppercase code, phone optional, duplicate code 409; PATCH only `booked` → `no_show`/`cancelled`; kiosk check-in by code; phone tie-break earliest today else earliest upcoming booked; unknown 404; second check-in 409; appointment ticket ordering with policy on/off) in `server/tests/integration/appointments.test.ts`
- [x] T065 [P] [US4] Write failing integration tests for admin management (rooms, visit reasons, users CRUD per `data-model.md` validation rules; last-active `LAST_ADMIN`/`LAST_ROOM`/`LAST_REASON` 409s; settings GET/PUT incl. `appointments_before_walkins`, `announcements_enabled`; audit entries) in `server/tests/integration/admin.test.ts`
- [x] T066 [P] [US4] Write failing component tests for admin pages (visit reasons, users, settings, appointments management) in `client/tests/admin.test.tsx`
- [x] T067 [US4] Extend failing Playwright E2E for priority actions, appointment check-in, and admin creation flows in `e2e/staff-queue.spec.ts`

### Implementation for User Story 4

- [x] T068 [US4] Implement priority action and appointment/check-in services citing `data-model.md` `appointments.code`, `appointments.scheduled_at`, `appointments.phone`, `appointments.visit_reason_id`, `appointments.status`, `appointments.ticket_id`, `tickets.priority`, `tickets.urgent_reason`, `tickets.appointment_id`, `tickets.type`, `clinic_settings.value`, `clinic_settings.appointments_before_walkins` in `server/src/services/tickets.ts`, `server/src/services/appointments.ts`
- [x] T069 [US4] Implement appointment routes and priority route in `server/src/routes/appointments.ts`, `server/src/routes/queue.ts`
- [x] T070 [US4] Implement admin services for rooms, visit reasons, users, settings with last-active guards and audit entries citing `data-model.md` `clinic_settings.clinic_timezone`, `clinic_settings.operating_hours_open`, `clinic_settings.operating_hours_close`, `clinic_settings.appointments_before_walkins`, `clinic_settings.announcements_enabled` in `server/src/services/admin.ts`
- [x] T071 [US4] Implement admin REST routes in `server/src/routes/admin.ts`
- [x] T072 [US4] Implement `POST /api/kiosk/appointments/check-in` route in `server/src/routes/kiosk.ts`
- [x] T073 [US4] Implement admin app shell and pages for visit reasons, users, settings, appointments in `client/src/admin/AdminApp.tsx`, `client/src/admin/ReasonsPage.tsx`, `client/src/admin/UsersPage.tsx`, `client/src/admin/SettingsPage.tsx`, `client/src/admin/AppointmentsPage.tsx`
- [x] T074 [US4] Implement admin rooms page in `client/src/admin/RoomsPage.tsx`
- [x] T075 [US4] Implement staff appointment create/cancel/mark-no-show panel in `client/src/staff/AppointmentsPanel.tsx`
- [x] T076 [US4] Wire `/admin` route and admin role guard in `client/src/main.tsx`, `client/src/admin/AdminApp.tsx`; run and fix US4 tests; validate US4 checkpoint

**Checkpoint**: User Stories 1–4 verified independently

---

## Phase 7: User Story 5 - Touch interface works in landscape and portrait (Priority: P2)

**Goal**: Kiosk and display adapt automatically between 1920x1080 landscape and 1080x1920 portrait with no clipping, 48 px touch targets, WCAG 2.1 AA, and preserved in-progress state; staff/admin screens are keyboard-operable and tablet-responsive.

**Independent Test**: In both viewports every kiosk and display screen fits with no clipped controls, all interactive targets measure at least 48 px, rotation mid-session keeps entered info, and staff/admin screens pass keyboard/focus/label checks.

### Tests for User Story 5 ⚠️

- [x] T077 [P] [US5] Write failing component tests for `useOrientation`, portrait/landscape layouts, state preservation across orientation change, and accessibility basics (labels, focus, non-colour status, reduced motion, 48 px targets) in `client/tests/orientation.test.tsx`
- [x] T078 [US5] Write failing Playwright E2E for both viewports on kiosk/display (no overflow or clipping, >=48 px controls, mid-session resize state preserved, 3 m font proxy) and staff/admin keyboard/focus/tablet-width checks in `e2e/orientation.spec.ts`

### Implementation for User Story 5

- [x] T079 [US5] Implement `useOrientation` hook and orientation utilities in `client/src/shared/useOrientation.ts`
- [x] T080 [US5] Implement portrait and landscape layouts with container/media queries in `client/src/kiosk/kiosk.css`, `client/src/display/display.css`, `client/src/shared/layout.css`
- [x] T081 [US5] Implement accessibility fixes across visitor screens (programmatic labels, visible focus, text/icon status cues, reduced-motion support) in `client/src/kiosk/KioskApp.tsx`, `client/src/display/DisplayApp.tsx`, `client/src/shared/TouchButton.tsx`
- [x] T082 [US5] Implement staff/admin tablet responsiveness, keyboard operation, focus styling, and touch-target minimum in `client/src/staff/staff.css`, `client/src/admin/admin.css`, `client/src/app.css`
- [x] T083 [US5] Run and fix `e2e/orientation.spec.ts` and US5 component tests; validate US5 checkpoint

**Checkpoint**: User Stories 1–5 verified independently

---

## Phase 8: User Story 6 - Multi-room routing and ticket transfer (Priority: P3)

**Goal**: Staff can transfer a called or in-service ticket to another active room/counter without losing history, with the same occupied-room warning rule, and inactive rooms are excluded from choices while remaining in history.

**Independent Test**: With two active rooms, transferring an in-service ticket from Room A to Room B updates the current room everywhere, keeps Room A in the event history, warns on occupied targets, and rejects inactive targets.

### Tests for User Story 6 ⚠️

- [x] T084 [P] [US6] Write failing integration tests for transfers (roles per transition table; target must be active; occupied target 409/`confirmOccupied` excluding the ticket itself; timestamps and `ticket_events` preserved; deactivated room excluded from choices but kept in history) in `server/tests/integration/transfer.test.ts`
- [x] T085 [P] [US6] Write failing component tests for transfer dialog (room chooser, occupied warning confirm, cancel leaves state unchanged) in `client/tests/transfer.test.tsx`
- [x] T086 [US6] Extend failing Playwright E2E for in-service transfer, occupied-room warning on transfer, and deactivated-room history in `e2e/staff-queue.spec.ts`

### Implementation for User Story 6

- [x] T087 [US6] Implement transfer service (occupied rule with self-exclusion, events, audit) extending `server/src/services/queue.ts`
- [x] T088 [US6] Implement `POST /api/tickets/{id}/transfer` route in `server/src/routes/queue.ts`
- [x] T089 [US6] Implement transfer dialog and room chooser in `client/src/staff/TransferDialog.tsx`, `client/src/staff/TicketDetail.tsx`
- [x] T090 [US6] Run and fix transfer E2E and US6 tests in `e2e/staff-queue.spec.ts`; validate US6 checkpoint

**Checkpoint**: User Stories 1–6 verified independently

---

## Phase 9: User Story 7 - Daily reports and operational insights (Priority: P3)

**Goal**: Staff and admins view daily/range summaries (including unfinished and by-room/by-hour breakdowns), export CSV, browse history and audit log, and admins can delete ticket history with confirmation while the audit log remains intact.

**Independent Test**: After known outcomes, daily counts and averages match ticket history; a range includes both endpoint dates; CSV contains the FR-028 columns; 12-month summary and export finish under 2 seconds on 55,000 tickets; deleting a ticket removes it and its events, leaves the audit log, and records the deletion.

### Tests for User Story 7 ⚠️

- [x] T091 [P] [US7] Write failing integration tests for reports (daily counts incl. `unfinished` = waiting/called/in_service/on_hold per `data-model.md`, archived included, averages, `byRoom`/`byHour`; inclusive `from`/`to` summary; CSV columns/BOM/quoting; 55,000-ticket seeded timing under 2 s per SC-011; plus a 150-ticket clinic-day integrity assertion: every ticket reaches a resolved state or remains waiting, unique `(day, number)`, zero loss or duplication per SC-004) in `server/tests/integration/reports.test.ts`
- [x] T092 [P] [US7] Write failing integration tests for history/audit/deletion (ticket list filters, ticket detail events; audit-log filters/pagination; `DELETE`/purge require `confirm=true`, remove tickets and `ticket_events`, keep audit entries and add deletion entry; audit append-only triggers) in `server/tests/integration/audit-admin.test.ts`
- [x] T093 [P] [US7] Write failing component tests for reports page, CSV download trigger, audit log page, and delete-history confirmation dialogs in `client/tests/reports.test.tsx`, `client/tests/audit.test.tsx`
- [x] T094 [US7] Write failing Playwright E2E for daily summary reconciliation, CSV download, 12-month timing, audit entries, and deletion flow in `e2e/reports.spec.ts`

### Implementation for User Story 7

- [x] T095 [US7] Implement report queries and CSV streaming export in `server/src/services/reports.ts`
- [x] T096 [US7] Implement report routes `/api/reports/daily`, `/api/reports/summary`, `/api/reports/export.csv` in `server/src/routes/reports.ts`
- [x] T097 [US7] Implement audit-log query and ticket deletion/purge services with confirmation checks and deletion audit entries in `server/src/services/audit.ts`, `server/src/services/history.ts`
- [x] T098 [US7] Implement admin audit-log and ticket-deletion/purge endpoints in `server/src/routes/admin.ts`
- [x] T099 [US7] Implement staff reports page with date-range picker and CSV download in `client/src/staff/Reports.tsx`
- [x] T100 [US7] Implement admin audit page and delete-history dialogs and wire routes in `client/src/admin/AuditPage.tsx`, `client/src/admin/DeleteHistory.tsx`, `client/src/admin/AdminApp.tsx`
- [x] T101 [US7] Run and fix `e2e/reports.spec.ts` and US7 tests; validate US7 checkpoint

**Checkpoint**: All user stories should now be independently functional

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories

- [x] T102 Write failing integration test for backup cadence and restore procedure (backup file at startup, 14-copy retention, restoring recovers 100% of tickets and settings per SC-013) in `server/tests/integration/backup.test.ts`
- [x] T103 Implement backup service (startup + 24-hour copies, 14-file retention) in `server/src/services/backup.ts`
- [x] T104 Write failing integration tests for the hourly sweep (previous-clinic-day unfinished tickets archived; skipped/no-show not archived; `kiosk_requests` older than 24 h pruned) in `server/tests/integration/sweep.test.ts`
- [x] T105 Implement archive sweep and request-key pruning in `server/src/services/sweep.ts`
- [x] T106 Wire backup scheduler and startup/hourly sweep in `server/src/index.ts`
- [x] T107 Write failing Playwright E2E for resilience (server restart resync, screen reload, offline read-only then resync, mid-action drop all-or-nothing, overnight archive and number reset) in `e2e/resilience.spec.ts`
- [x] T108 [P] Write `README.md` with setup, run, first-admin creation, and the backup/restore runbook (FR-033)
- [x] T109 Code cleanup and security review pass across `server/src/`, `client/src/` (verify audit coverage, role checks, and boundary validation on every route; no new features)
- [x] T110 Run full automated suites (`npm test`, `npm run test:e2e`) and fix all failures; verify SC-003 and SC-010 update timings on a local server
- [x] T111 Run manual quickstart scenarios 1–9 from `quickstart.md` on a built server in both landscape and portrait; record results
- [x] T112 Verify clean install and build (`npm ci`, `npm run build`) from a fresh checkout; update `README.md` if any command changed

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Stories (Phase 3+)**: All depend on Foundational phase completion
  - User stories can then proceed in parallel (if staffed)
  - Or sequentially in priority order (P1 → P2 → P3)
- **Polish (Final Phase)**: Depends on all desired user stories being complete

### User Story Dependencies

- **User Story 1 (P1)**: Can start after Foundational (Phase 2) - No dependencies on other stories
- **User Story 2 (P1)**: Can start after Foundational (Phase 2) - Uses US1's ticket data but is independently testable by creating tickets through the staff console endpoint
- **User Story 3 (P2)**: Can start after Foundational (Phase 2) - Board data comes from tickets created/called via US1/US2 endpoints; independently testable once those exist
- **User Story 4 (P2)**: Can start after Foundational (Phase 2) - Appointments, priority, and admin management build on ticket/queue services; independently testable
- **User Story 5 (P2)**: Depends on the kiosk (US1), staff (US2), and display (US3) screens existing to apply orientation and accessibility work
- **User Story 6 (P3)**: Depends on US2 lifecycle actions and US4 rooms admin; independently testable once rooms exist
- **User Story 7 (P3)**: Depends on US2 ticket lifecycle/events and US4 admin auth; independently testable on seeded ticket data

### Within Each User Story

- Tests MUST be written and FAIL before implementation
- Domain modules before services
- Services before endpoints
- Core implementation before integration
- Story complete before moving to next priority

### Parallel Opportunities

- All Setup tasks marked [P] can run in parallel
- Foundational [P] tasks can run in parallel (different files)
- Once Foundational finishes, US1 and US2 (both P1) can proceed in parallel by different developers; US3/US4 can start once their needed endpoints exist
- All test tasks marked [P] for a story can run in parallel
- Component tests for client work run in parallel with server integration tests for the same story

---

## Parallel Example: User Story 1

```bash
# Launch all US1 tests together:
Task: "Write failing unit tests for position and estimated wait in server/tests/unit/wait-estimate.test.ts"
Task: "Write failing component tests for kiosk walk-in flow in client/tests/kiosk.test.tsx"
Task: "Write failing Playwright E2E for walk-in ticketing in e2e/kiosk.spec.ts"
```

## Parallel Example: User Story 4

```bash
# Launch US4 test suites together:
Task: "Write failing integration tests for priority actions in server/tests/integration/priority.test.ts"
Task: "Write failing integration tests for appointments in server/tests/integration/appointments.test.ts"
Task: "Write failing integration tests for admin management in server/tests/integration/admin.test.ts"
Task: "Write failing component tests for admin pages in client/tests/admin.test.tsx"
```

---

## Implementation Strategy

### MVP First (User Stories 1 + 2)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL - blocks all stories)
3. Complete Phase 3: User Story 1 (kiosk ticketing)
4. Complete Phase 4: User Story 2 (staff queue actions)
5. **STOP and VALIDATE**: A visitor gets a ticket and staff calls it to a room (MVP)
6. Deploy/demo if ready

### Incremental Delivery

1. Complete Setup + Foundational → Foundation ready
2. Add US1 + US2 → Test independently → Deploy/Demo (MVP: ticketing + calling)
3. Add US3 (display + audio) → Test independently → Deploy/Demo
4. Add US4 (priority, appointments, admin) → Test independently → Deploy/Demo
5. Add US5 (orientation + accessibility) → Test independently → Deploy/Demo
6. Add US6 (transfers) → Test independently → Deploy/Demo
7. Add US7 (reports, audit, deletion) → Test independently → Deploy/Demo
8. Polish: backup/restore, sweep, resilience E2E, full validation

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together
2. Once Foundational is done:
   - Developer A: US1 kiosk ticketing
   - Developer B: US2 staff queue (depends on shared ticket schema only)
3. After US1–US4:
   - Developer C: US3 display, Developer D: US4 admin/appointments; then US5/US6/US7 in parallel where files do not overlap

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Verify tests fail before implementing
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- Avoid: vague tasks, same file conflicts, cross-story dependencies that break independence
- Every constrained field in `data-model.md` is cited in schema tasks T011–T013 and implementation tasks T019, T037, T049, T068

---

## Phase 11: Convergence

- [x] T113 Show owner name, visit reason, appointment flag, wait duration, and current status in staff queue rows and ticket detail (`client/src/staff/QueueBoard.tsx`, `client/src/staff/TicketDetail.tsx`, `client/tests/staff-queue.test.tsx`) per FR-011 (partial)
- [x] T114 Display creation, call, service-start, and completion timestamps in the staff ticket detail event history and day history list (`client/src/staff/TicketDetail.tsx`, `client/src/staff/History.tsx`, `client/tests/staff-queue.test.tsx`) per FR-020 (partial)
- [x] T115 Show a clearly labelled reconnecting state and read-only controls when disconnected on kiosk screens and the admin console (`client/src/kiosk/KioskApp.tsx`, `CheckTicket.tsx`, `TicketIssued.tsx`, `AppointmentCheckIn.tsx`, `client/src/admin/AdminApp.tsx`, tests) per FR-029 (partial)
- [x] T116 Exclude previous-clinic-day unfinished tickets from active queue snapshots and call-next before the archive sweep runs (filter active queue/ticket queries by current clinic day or archive lazily on queue read; day-boundary integration test in `server/tests/integration/sweep.test.ts`, `server/src/services/tickets.ts`, `server/src/services/queue.ts`) per FR-030 (partial)
- [x] T117 Pair an icon with the plain-language label on every kiosk primary action/status control (`client/src/kiosk/` components and `client/tests/kiosk.test.tsx`) per FR-008 (partial)
- [x] T118 Show the inclusive date-range report summary/totals in the staff Reports page from `/api/reports/summary` alongside the daily summary and CSV export (`client/src/staff/Reports.tsx`, `client/tests/reports.test.tsx`, `e2e/reports.spec.ts`) per FR-028 (partial)

## Phase 12: Convergence

- [x] T119 Use the on-screen keyboard (including digits for code and phone entry) for kiosk appointment check-in so no physical keyboard is required (`client/src/kiosk/AppointmentCheckIn.tsx`, `client/src/kiosk/OnScreenKeyboard.tsx`, `client/tests/kiosk.test.tsx`) per FR-007 (partial)
- [x] T120 Make day history rows selectable to open TicketDetail so staff can view the full event timeline, timestamps, and every status change for completed, skipped, no-show, and cancelled tickets (`client/src/staff/History.tsx`, `client/src/staff/StaffApp.tsx`, `client/tests/staff-queue.test.tsx`) per FR-020 (partial)
- [x] T121 Honor the persisted `clinic_timezone` setting at runtime (with env fallback) for clinic-day boundaries, ticket numbering, queue/public-board filters, reports, appointment tie-breaking, audit filters, sweep, and backup filenames; test that updating the setting changes clinic-day behavior (`server/src/routes/`, `server/src/services/`, `server/src/index.ts`, server tests) per FR-003/FR-021 (partial)
- [x] T122 Render staff and admin timestamps in the clinic's configured timezone by exposing the clinic timezone to clients, formatting TicketDetail/History/AuditPage times in it, and parsing appointment `datetime-local` input in clinic-local time (`client/src/shared/format.ts`, `client/src/staff/`, `client/src/admin/`, client tests) per plan: timestamps displayed in clinic timezone (contradicts)
- [x] T123 Filter `GET /api/public/board` called/in-service rows to the current clinic day so previous-day unarchived tickets never appear on the public display before the sweep runs (`server/src/routes/public.ts`, `server/tests/integration/public.test.ts`, `server/tests/integration/sweep.test.ts`) per FR-030 (partial)
- [x] T124 Show each appointment's scheduled time, owner name, visit reason, and optional phone in the staff and admin appointment lists (`client/src/staff/AppointmentsPanel.tsx`, `client/tests/staff-queue.test.tsx`, `client/tests/admin.test.tsx`) per FR-005 (partial)
- [x] T125 Disable submit and confirm actions while disconnected in forms and dialogs that may already be open — AddWalkInForm, TransferDialog, and OccupiedRoomDialog (`client/src/staff/AddWalkInForm.tsx`, `client/src/staff/TransferDialog.tsx`, `client/src/staff/OccupiedRoomDialog.tsx`, `client/src/staff/QueueBoard.tsx`, `client/src/staff/TicketDetail.tsx`, `client/tests/staff-queue.test.tsx`, `client/tests/transfer.test.tsx`) per FR-029 (partial)
- [x] T126 Refresh the `vetq_session` cookie expiry on authenticated activity so the browser cookie matches the sliding 12-hour server session (`server/src/middleware/auth.ts`, `server/tests/integration/auth.test.ts`) per FR-010 (partial)

## Phase 13: Post-Convergence Changes

- [x] T127 Allow receptionists to mark a called visitor as arrived (start service) via a clearly labelled "Visitor arrived — start service" action and update FR-010, REST contract, lifecycle rules, UI, and tests per FR-010 clarification
- [x] T128 Auto-generate unique appointment codes from the visit reason prefix plus random suffix when staff do not supply an explicit code, remove manual code entry from the appointment form, and update FR-005, REST contract, data model, quickstart, and tests per FR-005 clarification
- [x] T129 Require the display's Enable sound gesture on each page load instead of trusting stale localStorage, create/resume the AudioContext and prime speech synthesis inside the gesture, and update tests per FR-023
- [x] T130 Make display audio announcements play by default with no Enable sound button, keep a first-gesture unlock fallback and document the `--autoplay-policy=no-user-gesture-required` Chromium flag, and update tests/docs per FR-023 clarification
- [x] T131 Replace clinic-wide sequential ticket numbers with per-visit-reason prefixed ticket codes (staff-set prefix, per-reason daily sequence, e.g. G01), expose prefix management in /admin and an alphanumeric Check my ticket keypad, and update spec, contract, data model, migrations, UI, and tests per FR-003 clarification
- [x] T132 Make display mute non-persistent, defer blocked announcements until the first user gesture anywhere and replay them, broaden gesture unlock events, and show a "Click anywhere to enable sound" status when autoplay blocks a call; update tests per FR-023
- [x] T133 Replace browser speech synthesis on the display with server-side Kokoro-82M TTS (`kokoro-js`, local offline ONNX model via `npm run setup-tts`, `GET /api/public/announcements/{number}` with phrase caching, browser speech fallback), add setup/docs/plan/research updates and tests per FR-023 clarification
- [x] T134 Remove the display's Mute control and persisted mute state, await suspended AudioContext resume before treating playback as blocked (auto-play when the browser allows it), and update tests/docs per FR-023 clarification
- [x] T135 Remove the "Click anywhere to enable sound" badge and add `npm run display` to launch Chrome/Edge with `--autoplay-policy=no-user-gesture-required` for automatic display audio, updating tests/docs per FR-023 clarification
- [x] T136 Redesign the whole product in the dealt framed-sheet style with IBM Plex Sans/Mono bundled offline, sage-tinted frame, white sheets, paw brand mark, rebuilt landing, login, kiosk, display, staff and admin compositions; keep stack, CSS method, routes, forms and payloads; inspection gate 0 FAIL on all screens
