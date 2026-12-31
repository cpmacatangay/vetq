# Implementation Plan: Vet Clinic Queue Management System

**Branch**: `001-vet-clinic-queue` | **Date**: 2026-12-30 | **Spec**: [spec.md](./spec.md)

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

A self-hosted, clinic-local web application that runs a single waiting-line queue for a
veterinary clinic. One Node.js process serves a REST API, a Server-Sent Events (SSE) change
stream, and a React single-page app with four screens: touch kiosk (`/kiosk`), public
now-serving display with audio announcements (`/display`), staff queue console with reports
(`/staff`), and administration (`/admin`). State lives in a single SQLite file via Node's
built-in `node:sqlite` module, so there is no database server, no native compilation, and no
internet dependency at runtime. All visitor screens are responsive CSS layouts verified in
landscape (1920x1080) and portrait (1080x1920) touch viewports, meeting WCAG 2.1 AA and
48 px touch targets.

The design covers all 33 functional requirements (FR-001 to FR-033) and 13 success criteria
(SC-001 to SC-013): daily sequential ticketing, idempotent kiosk submission, kiosk "Check my
ticket" status lookup, appointment management and check-in, urgent priority, staff
call/recall/skip/hold/transfer lifecycle, public display with pet-name-only exposure and
limited to 5 called + 5 next tickets, once-per-call audio announcements with visible
muted/unavailable indication, touch UI for both orientations plus accessible staff screens,
daily and range reports with CSV export, append-only audit log, indefinite retention with
audited administrator deletion, daily backups with restore, and reconnect/resync after
screen or server restarts or network interruption.

## Technical Context

**Language/Version**: TypeScript 7.1 on Node.js 26.13 (server and client); Node version
checked into development environment (`node --version` = v26.13.0)

**Primary Dependencies**: Server runtime — `fastify` 5.12, `@fastify/static` 11.0,
`@fastify/cookie` 11.1, `kokoro-js` 1.2.1 with `@huggingface/transformers` 3.8.1 (Kokoro-82M
q8 ONNX announcement TTS, model downloaded once to `data/models/`); Node built-ins
`node:sqlite`, `node:crypto`. Client runtime —
`react` 19.3, `react-dom` 19.3, bundled `@fontsource/ibm-plex-sans` 6.0.2 and
`@fontsource/ibm-plex-mono` 6.0.2 (offline IBM Plex webfonts for the framed-sheet UI);
browser-native `EventSource`, `fetch`, `SpeechSynthesis`, Web Audio. Build/dev — `vite` 8.4,
`@vitejs/plugin-react` 6.4, `typescript` 7.1. Test — `vitest` 5.1,
`@testing-library/react` 16.3, `jsdom` 31.3, `@playwright/test` 1.66. Exact versions pinned
in `package-lock.json`.

**Storage**: SQLite via built-in `node:sqlite` (`DatabaseSync`), single file
`data/vetq.db`, WAL journal mode, migrations as numbered SQL files in `server/migrations/`
applied at startup; daily backup copy under `data/backups/`.

**Testing**: Vitest for domain unit tests and Fastify `inject` integration tests against a
temporary SQLite file per suite; Playwright (Chromium) for end-to-end flows including both
orientations, multi-device contexts, and offline/reconnect simulation.

**Target Platform**: Clinic-local server on Windows 11 or Linux running Node 26; LAN clients
on current Chromium (Edge/Chrome in kiosk/fullscreen mode) on touch monitors and staff
computers/tablets.

**Project Type**: Web application — single Node process serving REST + SSE + built React SPA.

**Performance Goals**: Any queue state change reaches all connected screens in under 2 s
(design target under 500 ms on a clinic LAN via SSE), including kiosk status position and
wait-range refresh (SC-010); kiosk screen transitions respond in under 200 ms; daily summary,
12-month summary, and 12-month CSV export each in under 2 s (design target under 1 s) for a
clinic issuing 150 tickets per day (SC-011); at least 10 simultaneous screens supported.

**Constraints**: No internet access at runtime; no native compilation or database server;
state persisted in SQLite so a screen or server restart loses nothing; SSE clients resync
after a network interruption of up to 5 minutes (SC-009); Kokoro model files live locally so
announcements work with no internet at runtime; kiosk ticket submission idempotent
per request key (FR-002); all visitor screens meet WCAG 2.1 AA, 48 px minimum touch targets,
and no clipping in landscape (1920x1080) or portrait (1080x1920); staff/admin screens are
keyboard-operable, responsive to tablet sizes, and meet the same touch-target minimum on
touch devices (FR-026); timestamps stored in UTC and displayed in the clinic's configured
timezone; no automatic deletion or anonymization of ticket history (FR-032); daily backup
with at least 14 copies and a documented restore procedure (FR-033, SC-013).

**Scale/Scope**: One clinic, one waiting room; up to 5 kiosk/display screens and 10 staff
devices; up to 10 rooms/counters; 150 tickets per clinic day; 7 user stories, 33 functional
requirements, 13 success criteria.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- **I. Spec-Driven Development (NON-NEGOTIABLE)**: PASS — the plan implements only FR-001 to
  FR-033 and SC-001 to SC-013; stack decisions are recorded here and in `research.md` as
  required by the Technical Constraints section of the constitution; no feature outside the
  spec is introduced.
- **II. Simplicity Over Speculation**: PASS — three server runtime dependencies and two
  client runtime dependencies; `node:sqlite` replaces an ORM/driver; no client router,
  state-management library, CSS framework, or message broker; SSE replaces WebSocket
  plumbing. Every dependency is justified in `research.md`.
- **III. Test-First Verification (NON-NEGOTIABLE)**: PASS — domain rules (ordering, lifecycle
  transitions, wait estimate) get Vitest unit tests; API behavior gets `inject` integration
  tests; kiosk/display/staff flows, orientation, concurrency, and resync get Playwright
  tests. `tasks.md` will order failing tests before implementation for each slice.
- **IV. Secure Boundaries and Data Integrity**: PASS — every request body/query validated at
  the REST boundary; scrypt password hashing; HttpOnly `SameSite=Lax` session cookies with
  server-side session records; role checks on every staff/admin route; public endpoints
  expose only ticket number, pet name, room name, status, and position (kiosk status view
  never returns names); append-only audit log; destructive history deletion requires
  explicit confirmation and is audited; last-active admin/room/visit-reason guards; daily
  database backup with at least 14 copies and a documented restore procedure.
- **V. Small, Traceable Changes**: PASS — implementation is sliced vertically by user story;
  each task in `tasks.md` maps to FR/SC identifiers and stays reviewable in one sitting.

**Post-design re-check (after Phase 1)**: PASS — Phase 1 added no dependencies, services, or
architectural layers beyond those listed above; no constitution violations; Complexity
Tracking is not required.

## Project Structure

### Documentation (this feature)

```text
specs/001-vet-clinic-queue/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
│   ├── rest-api.md
│   └── sse.md
├── checklists/
│   └── requirements.md  # Spec quality checklist (from /speckit-specify)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
package.json                 # npm workspaces: server, client; root scripts build/start/test/e2e
README.md                    # setup, run, and the backup/restore runbook (FR-033)
server/
├── package.json
├── src/
│   ├── index.ts             # entry: load config, open DB, listen
│   ├── app.ts               # Fastify app factory: plugins, routes, static SPA fallback
│   ├── config.ts            # env: PORT, DATA_DIR, CLINIC_TZ, session/cookie settings
│   ├── db.ts                # node:sqlite connection, WAL, migration runner, transactions
│   ├── migrations/
│   │   ├── 001_init.sql
│   │   └── ...
│   ├── domain/              # pure, unit-tested rules (no I/O)
│   │   ├── ordering.ts      # queue ordering key (urgent, appointment, arrival)
│   │   ├── lifecycle.ts     # allowed status transitions per action and role
│   │   └── wait-estimate.ts # position and approximate wait range
│   ├── services/            # ticket ops, queue, appointments, rooms, users, settings,
│   │                        # reports, audit, backup, day-archive sweep, revision hub
│   ├── routes/              # auth, kiosk, public, staff, reports, admin, events (SSE)
│   └── middleware/          # session auth, role guard, input validation helpers
├── scripts/
│   └── create-admin.ts      # CLI to create the first administrator
└── tests/
    ├── unit/                # ordering, lifecycle, wait-estimate, validation
    └── integration/         # Fastify inject + temporary SQLite per test file

client/
├── package.json
├── index.html
├── vite.config.ts
├── src/
│   ├── main.tsx             # path-based route switch: /kiosk /display /staff /admin /login
│   ├── api.ts               # typed fetch client, EventSource subscription + resync
│   ├── theme.css            # design tokens, contrast, touch-target sizing
│   ├── app.css              # shared layout and orientation rules
│   ├── shared/              # TouchButton, useOrientation, useLiveSnapshot, Modal, formatting
│   ├── kiosk/               # KioskApp, Home, WalkInFlow, AppointmentFlow, TicketIssued
│   ├── display/             # DisplayApp, NowServing, NextUp, AudioAnnouncer
│   ├── staff/               # StaffApp, Login, QueueBoard, TicketDetail, Reports, History
│   └── admin/               # AdminApp, RoomsPage, ReasonsPage, UsersPage, SettingsPage,
│                            # AppointmentsPage, AuditPage, DeleteHistory
└── tests/                   # component tests (Vitest + Testing Library + jsdom)

e2e/
├── playwright.config.ts     # projects: landscape 1920x1080, portrait 1080x1920
├── fixtures.ts              # server bootstrap, temp DB, admin login helpers
├── kiosk.spec.ts            # US1 / FR-001..008
├── staff-queue.spec.ts      # US2, US4, US6 / FR-009..021
├── display.spec.ts          # US3 / FR-022..024
├── orientation.spec.ts      # US5 / FR-025..026
├── reports.spec.ts          # US7 / FR-027..028
└── resilience.spec.ts       # FR-029..032, SC-009
```

**Structure Decision**: Single repository organized as an npm workspace with a `server/`
workspace (Fastify API + SSE + SQLite + domain rules) and a `client/` workspace (React SPA
built by Vite into `client/dist`, served as static files by the server with SPA fallback),
plus a root `e2e/` Playwright suite. This matches the web-application structure in the
template's Option 2, adapted so one process and one build serve everything and the clinic
needs a single `npm start` target.

## Complexity Tracking

> No constitution violations. The Complexity Tracking table is not required.
