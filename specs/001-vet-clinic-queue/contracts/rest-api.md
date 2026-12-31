# REST API Contract

**Feature**: `001-vet-clinic-queue` | **Base URL**: same origin as the SPA, prefix `/api`

All request and response bodies are JSON (`application/json; charset=utf-8`) except the CSV
export (`text/csv`) and the SSE stream (`text/event-stream`, see [sse.md](./sse.md)).
Timestamps are ISO-8601 UTC strings. Dates (`day`, `date`, `from`, `to`) are clinic-local
`YYYY-MM-DD` strings.

## Conventions

- **Auth**: staff/admin endpoints require the `vetq_session` cookie (HttpOnly, SameSite=Lax,
  Path=/, 12 h expiry refreshed on activity). Missing/expired → `401 UNAUTHENTICATED`.
  Insufficient role → `403 FORBIDDEN`.
- **Error envelope**:

```json
{
  "error": {
    "code": "ROOM_OCCUPIED",
    "message": "Room 1 already has Ticket 12 in service",
    "details": {
      "room": { "id": 1, "name": "Room 1" },
      "activeTickets": [
        { "id": 7, "number": 12, "petName": "Luna", "status": "in_service" }
      ]
    }
  }
}
```

- **Validation**: all bodies and query parameters are validated at the boundary before any
  domain logic runs. Invalid input → `400 VALIDATION_ERROR` with
  `details: [{ "field": "petName", "message": "required, 1-60 characters" }]`.
- **Common error codes**: `400 VALIDATION_ERROR`, `400 CONFIRMATION_REQUIRED`,
  `401 UNAUTHENTICATED`, `401 INVALID_CREDENTIALS`, `403 FORBIDDEN`, `404 NOT_FOUND`,
  `404 NO_WAITING_TICKETS`, `404 APPOINTMENT_NOT_FOUND`, `404 TICKET_NOT_FOUND`,
  `409 INVALID_TRANSITION`, `409 ROOM_OCCUPIED`, `409 APPOINTMENT_ALREADY_CHECKED_IN`,
  `409 DUPLICATE_CODE`, `409 DUPLICATE_NAME`, `409 DUPLICATE_PREFIX`, `409 DUPLICATE_USERNAME`,
  `409 LAST_ADMIN`, `409 LAST_ROOM`, `409 LAST_REASON`,
  `429 TOO_MANY_ATTEMPTS`, `429 RATE_LIMITED`, `503 TTS_UNAVAILABLE`.
- **Rate limits**: kiosk/public endpoints 60 requests/min per IP; login 5 failed attempts per
  15 minutes per username+IP.

## Permission matrix

| Capability | receptionist | clinical | admin |
| --- | --- | --- | --- |
| Kiosk/public endpoints, SSE | public | public | public |
| View queue, tickets, history, reports, appointments | yes | yes | yes |
| Add walk-in at console | yes | no | yes |
| Call next, recall, skip, no-show, hold, return, mark priority | yes | yes | yes |
| Mark arrived / start service (called ticket) | yes | yes | yes |
| Complete service | no | yes | yes |
| Transfer called ticket | yes | yes | yes |
| Transfer in-service ticket | no | yes | yes |
| Cancel ticket | yes | no | yes |
| Create/update appointments | yes | no | yes |
| Manage rooms, visit reasons, users, settings, audit log, delete history | no | no | yes |

## TicketSummary shape

Used by staff endpoints:

```json
{
  "id": 7,
  "day": "2026-12-30",
  "number": "C01",
  "type": "walk_in",
  "priority": "standard",
  "urgentReason": null,
  "visitReason": "Check-up",
  "petName": "Luna",
  "ownerName": "Maria Santos",
  "status": "waiting",
  "roomId": null,
  "roomName": null,
  "appointmentCode": null,
  "recallCount": 0,
  "createdAt": "2026-12-30T02:14:05.120Z",
  "calledAt": null,
  "waitMinutes": 9
}
```

`number` is the ticket code string: the visit reason's 1-3 character prefix plus a zero-padded
per-reason daily sequence (`G01`, `G02`, `G100`). The same string is used in URLs, kiosk
lookup, public board, CSV export, and audio announcements.
`waitMinutes` is elapsed minutes since `createdAt` for waiting tickets; `null` otherwise.
`archived_at` tickets are returned only from history/report queries, never from
`GET /api/queue`.

## Auth

| Method | Path | Roles | Body / Query | Success | Errors | FR |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/api/auth/login` | public | `{ username, password }` | `200 { user }` + `Set-Cookie` | 401 `INVALID_CREDENTIALS`, 429 `TOO_MANY_ATTEMPTS` | FR-010 |
| POST | `/api/auth/logout` | staff | — | `204` + clear cookie | 401 | FR-010 |
| GET | `/api/auth/me` | staff | — | `200 { user: { id, username, displayName, role } }` | 401 | FR-010 |

## Kiosk and public (no session)

| Method | Path | Body / Query | Success | Errors | FR |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/kiosk/bootstrap` | — | `200 { clinicName, visitReasons: [{ id, name }] }` (active reasons only) | — | FR-002, FR-006 |
| POST | `/api/kiosk/tickets` | `{ requestId, visitReasonId, petName, ownerName }` | `201 { ticket: { number, day, petName, position, estimatedWait: { minMinutes, maxMinutes } } }` | 400 `VALIDATION_ERROR` | FR-001–FR-004, FR-006 |
| POST | `/api/kiosk/appointments/check-in` | `{ code }` or `{ phone }` (exactly one) | `201 { ticket: { number, day, petName, type: "appointment", position, estimatedWait } }` | 400, 404 `APPOINTMENT_NOT_FOUND` (kiosk offers walk-in), 409 `APPOINTMENT_ALREADY_CHECKED_IN` | FR-005 |
| GET | `/api/kiosk/tickets/{number}` | — | `200 { ticket: { number, status, position, estimatedWait, roomName } }` for today's ticket by code (case-insensitive, e.g. `G01`; fields null when not applicable) | 404 `TICKET_NOT_FOUND` | FR-004, FR-024 |
| GET | `/api/public/board` | — | `200 { revision, announcementsEnabled, called: [{ number, petName, roomName, calledAt }], next: [{ number, petName }], updatedAt }` | — | FR-022, FR-023 |
| GET | `/api/public/announcements/{number}` | — | `200 audio/wav` speaking `Ticket {number}, {current room}` for today's called/in-service ticket (case-insensitive code; Kokoro TTS, cached) | 404 `TICKET_NOT_FOUND`, 503 `TTS_UNAVAILABLE` (display falls back to browser speech) | FR-023 |

Kiosk idempotency (FR-002): `requestId` is a UUID v4 generated by the kiosk client when the
confirmation step opens and reused on retry/double-tap. A repeat of an already-recorded
`requestId` returns `200` with the same ticket (current `position`/`estimatedWait`) and does
not issue a second ticket.

Kiosk status lookup (FR-004, FR-024): public, returns only `number`, `status`, one of
`waiting|called|in_service|on_hold|completed|skipped|no_show|cancelled`, `position` and
`estimatedWait` (only while `waiting`), and `roomName` (only while `called` or `in_service`).
It never returns pet or owner names, visit reason, or IDs.

Board rules: `called` lists up to 5 most recently called tickets, newest first by `calledAt`
(a recall updates `calledAt`, moving the ticket to the top and causing one new announcement);
`next` lists up to 5 waiting tickets in queue order. Only `number`, `petName`, and `roomName`
are ever exposed; owner names, visit reasons, urgent reasons, and IDs are excluded.

Audio trigger rule (FR-023): the display announces a `called` entry once whenever its
`calledAt` is newer than the last announced `calledAt` for that ticket; announcements are
English, speak only ticket number and room, and a visible badge shows "Audio muted" or
"Audio unavailable" when audio is muted, server-disabled (`announcementsEnabled: false`),
blocked by the browser, or no speech voice exists.

## Staff queue and tickets

| Method | Path | Roles | Body / Query | Success | Errors | FR |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/queue` | all staff | — | `200 { revision, waiting: [TicketSummary], onHold: [TicketSummary], inService: [TicketSummary], rooms: [{ id, name, active, activeTickets: [{ id, number, petName, status }] }], waitingCount }` | — | FR-011 |
| GET | `/api/tickets` | all staff | `?day=YYYY-MM-DD&status=&q=` (default: clinic today) | `200 { tickets: [TicketSummary] }` includes archived | — | FR-020 |
| GET | `/api/tickets/{id}` | all staff | — | `200 { ticket: TicketSummary, events: [{ id, action, fromStatus, toStatus, roomName, actorName, note, createdAt }] }` | 404 | FR-020 |
| POST | `/api/tickets` | receptionist, admin | `{ visitReasonId, petName, ownerName }` | `201 { ticket: TicketSummary }` (type `walk_in`, status `waiting`) | 400 | FR-017 |
| POST | `/api/queue/call-next` | all staff | `{ roomId, confirmOccupied?: boolean }` | `200 { ticket: TicketSummary }` (first waiting in queue order → `called`) | 404 `NO_WAITING_TICKETS`, 409 `ROOM_OCCUPIED`, 400 | FR-009, FR-012, FR-016 |
| POST | `/api/tickets/{id}/recall` | all staff | — | `200 { ticket }` (refreshes `calledAt`, increments `recallCount`; display re-announces and shows it first) | 409 `INVALID_TRANSITION` | FR-014 |
| POST | `/api/tickets/{id}/start` | all staff | — | `200 { ticket }` | 409 `INVALID_TRANSITION` | FR-013 |
| POST | `/api/tickets/{id}/complete` | clinical, admin | — | `200 { ticket }` | 409 `INVALID_TRANSITION` | FR-013 |
| POST | `/api/tickets/{id}/skip` | all staff | `{ note?: string }` | `200 { ticket }` | 409 `INVALID_TRANSITION` | FR-013, FR-014 |
| POST | `/api/tickets/{id}/no-show` | all staff | — | `200 { ticket }` | 409 `INVALID_TRANSITION` | FR-013, FR-014 |
| POST | `/api/tickets/{id}/hold` | all staff | — | `200 { ticket }` | 409 `INVALID_TRANSITION` | FR-019 |
| POST | `/api/tickets/{id}/return` | all staff | — | `200 { ticket }` (back to `waiting`, original `arrival_seq` and priority) | 409 `INVALID_TRANSITION` | FR-014, FR-019 |
| POST | `/api/tickets/{id}/cancel` | receptionist, admin | — | `200 { ticket }` | 409 `INVALID_TRANSITION` | FR-013 |
| POST | `/api/tickets/{id}/priority` | all staff | `{ priority: "urgent", reason }` or `{ priority: "standard" }` | `200 { ticket }` (waiting tickets only) | 400, 409 `INVALID_TRANSITION` | FR-015 |
| POST | `/api/tickets/{id}/transfer` | called: all staff; in-service: clinical/admin | `{ roomId, confirmOccupied?: boolean }` | `200 { ticket }` (same status, new room, history preserved) | 409 `ROOM_OCCUPIED`, 409 `INVALID_TRANSITION` | FR-018 |

Example `409 ROOM_OCCUPIED`:

```json
{
  "error": {
    "code": "ROOM_OCCUPIED",
    "message": "Room 1 already has tickets in service",
    "details": {
      "room": { "id": 1, "name": "Room 1" },
      "activeTickets": [
        { "id": 7, "number": 12, "petName": "Luna", "status": "in_service" }
      ]
    }
  }
}
```

Room snapshots and `ROOM_OCCUPIED` errors expose `activeTickets` — the room's `called` and
`in_service` tickets in call order. The list normally holds 0 or 1 entry and holds more than
one only after an occupied-room call or transfer was explicitly confirmed (FR-012, FR-018);
the UI warning names every currently active ticket in the target room.

Repeating the same request with `"confirmOccupied": true` performs the call/transfer and the
occupied-room confirmation is recorded in `ticket_events.note` and the audit log (FR-012).

The occupied-room check reads the room's other active tickets (`called` or `in_service`,
excluding the ticket being transferred itself) inside the same `BEGIN IMMEDIATE` transaction
as the assignment, so two simultaneous calls cannot both pass without confirmation
(FR-016, FR-018). The same warning-and-confirmation rule applies to `transfer`; a request
without `confirmOccupied: true` returns `409 ROOM_OCCUPIED` identically.

## Appointments (staff)

| Method | Path | Roles | Body / Query | Success | Errors | FR |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/api/appointments` | all staff | `?from=YYYY-MM-DD&to=YYYY-MM-DD` | `200 { appointments: [{ id, code, scheduledAt, phone, petName, ownerName, visitReason, status, ticketId }] }` | 400 | FR-005, FR-021 |
| POST | `/api/appointments` | receptionist, admin | `{ code?, scheduledAt, phone?, petName, ownerName, visitReasonId }` — `code` is generated from the visit reason when omitted | `201 { appointment }` | 400, 409 `DUPLICATE_CODE` | FR-005 |
| PATCH | `/api/appointments/{id}` | receptionist, admin | `{ status: "no_show" }` or `{ status: "cancelled" }` (from `booked` only) | `200 { appointment }` | 409 `INVALID_TRANSITION` | FR-005 |

Appointments are created by staff with a unique uppercase 4-12 character `code`, a
`scheduledAt` time, an existing active visit reason, pet and owner names, and an optional
phone number (7-15 digits). Appointment check-in matches the exact `code`, or else the
phone number among `booked` appointments — earliest appointment scheduled for today, or else
the earliest upcoming booked appointment. An appointment can be checked in once; a second
attempt returns `409 APPOINTMENT_ALREADY_CHECKED_IN`.

## Reports (all staff)

| Method | Path | Query | Success | FR |
| --- | --- | --- | --- | --- |
| GET | `/api/reports/daily` | `?date=YYYY-MM-DD` (default today) | `200 { date, issued, completed, skipped, noShow, cancelled, unfinished, avgWaitMinutes, avgServiceMinutes, byRoom: [{ roomId, roomName, completed, avgServiceMinutes }], byHour: [{ hour, issued, completed }] }` | FR-027 |
| GET | `/api/reports/summary` | `?from=&to=` | `200 { totals: { ...same counts/averages }, days: [{ date, issued, completed, skipped, noShow, cancelled, unfinished, avgWaitMinutes, avgServiceMinutes }] }` | FR-028 |
| GET | `/api/reports/export.csv` | `?from=&to=` | `text/csv; charset=utf-8` (UTF-8 BOM, RFC 4180 quoting). Columns: `day, number, type, priority, visitReason, petName, ownerName, status, roomName, createdAt, calledAt, serviceStartedAt, completedAt, waitMinutes, serviceMinutes` | FR-028 |

Reporting rules (FR-027, FR-028):

- All `date`/`from`/`to` parameters are clinic-local `YYYY-MM-DD`; ranges are inclusive of
  both endpoint dates.
- `issued` = tickets created that day. `completed`, `skipped`, `noShow`, `cancelled` count
  tickets reaching that resolved state for that day's tickets. `unfinished` = that day's
  tickets whose status at day end is `waiting`, `called`, `in_service`, or `on_hold`
  (archived or not; FR-030).
- `avgWaitMinutes` = mean `(called_at - created_at)` over tickets called that day (first
  call only); `avgServiceMinutes` = mean `(completed_at - service_started_at)` over tickets
  completed that day.
- Performance (SC-011): daily summary, 12-month summary, and 12-month CSV export each
  complete in under 2 seconds for a clinic issuing 150 tickets per day.

## Administration (admin role only)

| Method | Path | Body / Query | Success | Errors | FR |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/admin/rooms` | — | `200 { rooms: [{ id, name, type, active, sortOrder }] }` | — | FR-021 |
| POST | `/api/admin/rooms` | `{ name, type?, sortOrder? }` | `201 { room }` | 400, 409 `DUPLICATE_NAME` | FR-021 |
| PATCH | `/api/admin/rooms/{id}` | `{ name?, type?, active?, sortOrder? }` | `200 { room }` | 400, 404, 409 `LAST_ROOM` (cannot deactivate the last active room/counter) | FR-018, FR-021 |
| GET | `/api/admin/visit-reasons` | — | `200 { visitReasons: [{ id, name, prefix, active, sortOrder }] }` | — | FR-006 |
| POST | `/api/admin/visit-reasons` | `{ name, prefix?, sortOrder? }` — `prefix` is 1-3 chars `[A-Z][A-Z0-9]{0,2}` or auto-derived when omitted | `201 { visitReason }` | 400, 409 `DUPLICATE_NAME`, 409 `DUPLICATE_PREFIX` | FR-006, FR-021 |
| PATCH | `/api/admin/visit-reasons/{id}` | `{ name?, prefix?, active?, sortOrder? }` | `200 { visitReason }` | 400, 404, 409 `LAST_REASON` (cannot deactivate the last active visit reason), 409 `DUPLICATE_NAME`, 409 `DUPLICATE_PREFIX` | FR-021 |
| GET | `/api/admin/users` | — | `200 { users: [{ id, username, displayName, role, active, createdAt }] }` | — | FR-021 |
| POST | `/api/admin/users` | `{ username, displayName, role, password }` | `201 { user }` | 400, 409 `DUPLICATE_USERNAME` | FR-010, FR-021 |
| PATCH | `/api/admin/users/{id}` | `{ displayName?, role?, active?, password? }` | `200 { user }` | 400, 409 `LAST_ADMIN` (cannot deactivate or demote the last active admin) | FR-021 |
| GET | `/api/admin/settings` | — | `200 { settings: { clinic_timezone, operating_hours_open, operating_hours_close, appointments_before_walkins, announcements_enabled } }` | — | FR-021, FR-023 |
| PUT | `/api/admin/settings` | `{ settings: { key: value, ... } }` | `200 { settings }` | 400 (unknown key or invalid value) | FR-021 |
| GET | `/api/admin/audit-log` | `?from=&to=&actorId=&action=&limit=&offset=` | `200 { entries: [{ id, actorName, action, entityType, entityId, details, createdAt }], total }` | 400 | FR-031 |
| DELETE | `/api/admin/tickets/{id}` | `?confirm=true` | `200 { deleted: 1 }` removes the ticket and its `ticket_events`; audit entry kept | 400 `CONFIRMATION_REQUIRED`, 404 | FR-032 |
| POST | `/api/admin/tickets/purge` | `{ beforeDate: "YYYY-MM-DD", confirm: true }` | `200 { deleted: N }` deletes tickets with `day < beforeDate` and their events; audit entries kept | 400 `CONFIRMATION_REQUIRED` | FR-032 |

Password rules: 8-128 characters. Username: 3-32 chars, lowercase `[a-z0-9._-]`.

First-run defaults (FR-021): migrations seed one active room/counter ("Room 1"), the default
visit reasons (Consultation C, Vaccination V, Grooming G, Check-up K, Other O), the clinic timezone,
and `appointments_before_walkins = true`. The first administrator account is created with
`npm run create-admin` (documented in `README.md`); no web setup wizard exists. Deletion of
ticket history always requires `confirm=true` and writes a `tickets_deleted` audit entry
(FR-032, SC-012).

## Static UI routes

Served by the same process, all returning the SPA shell (`index.html`); unknown `/api/*`
paths return `404 NOT_FOUND`:

| Route | Purpose |
| --- | --- |
| `/kiosk` | Visitor touch kiosk (home, walk-in, appointment check-in, ticket issued, "Check my ticket") |
| `/display` | Public now-serving display with audio announcements and muted/unavailable badge |
| `/staff` | Staff login and queue console, ticket history, appointments, reports |
| `/admin` | Administration pages (login required, admin role) |
| `/login` | Shared staff sign-in page |

## Revision and consistency

Every mutating endpoint above increments `meta.revision` in the same transaction and
broadcasts it on the SSE stream after commit. Clients refetch snapshots on change (see
[sse.md](./sse.md)): staff screens fetch `/api/queue` and `/api/tickets`; the display fetches
`/api/public/board`; the kiosk ticket-issued screen and "Check my ticket" view fetch
`/api/kiosk/tickets/{number}` (so position and wait refresh within 2 seconds, SC-010).
Mutating endpoints return the updated entity so a caller can render immediately, but
authoritative ordering always comes from a fresh snapshot.
