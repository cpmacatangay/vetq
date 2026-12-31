# Data Model: Vet Clinic Queue Management System

**Feature**: `001-vet-clinic-queue` | **Date**: 2026-12-30 | **Spec**: [spec.md](./spec.md) |
**Plan**: [plan.md](./plan.md)

Storage: SQLite (`node:sqlite`, `DatabaseSync`) in WAL mode, single file `data/vetq.db`.
Timestamps are ISO-8601 UTC strings (`YYYY-MM-DDTHH:MM:SS.sssZ`). `day` columns are
clinic-local calendar dates (`YYYY-MM-DD`) in the configured clinic timezone. Booleans are
stored as integer `0`/`1`. IDs are `INTEGER PRIMARY KEY`.

## Tables

### `users`

| Column | Type | Constraints | Notes |
| -------- | ------ | ------------- | ------- |
| id | INTEGER | PK | |
| username | TEXT | NOT NULL, UNIQUE, lowercase, 3-32 chars `[a-z0-9._-]` | login name |
| display_name | TEXT | NOT NULL, 1-60 chars | shown in audit/history |
| role | TEXT | NOT NULL, CHECK IN (`receptionist`,`clinical`,`admin`) | permission matrix below |
| password_hash | TEXT | NOT NULL | `scrypt$N$r$p$<salt_b64>$<hash_b64>` |
| active | INTEGER | NOT NULL DEFAULT 1 | deactivated users cannot sign in |
| created_at | TEXT | NOT NULL | |

### `sessions`

| Column | Type | Constraints | Notes |
| -------- | ------ | ------------- | ------- |
| token_hash | TEXT | PK | SHA-256 hex of the random 32-byte cookie token |
| user_id | INTEGER | NOT NULL REFERENCES users(id) ON DELETE CASCADE | |
| created_at | TEXT | NOT NULL | |
| expires_at | TEXT | NOT NULL | 12 h from creation, extended on activity |

### `rooms`

| Column | Type | Constraints | Notes |
| -------- | ------ | ------------- | ------- |
| id | INTEGER | PK | |
| name | TEXT | NOT NULL, UNIQUE, 1-40 chars | e.g. "Room 1", "Vaccination Counter" |
| type | TEXT | NULL, 1-40 chars | optional label shown to staff only |
| active | INTEGER | NOT NULL DEFAULT 1 | inactive rooms are not offered for call/transfer, history keeps the reference |
| sort_order | INTEGER | NOT NULL DEFAULT 0 | display order |
| created_at | TEXT | NOT NULL | |

### `visit_reasons`

| Column | Type | Constraints | Notes |
| -------- | ------ | ------------- | ------- |
| id | INTEGER | PK | |
| name | TEXT | NOT NULL, UNIQUE, 1-40 chars | seed: Consultation, Vaccination, Grooming, Check-up, Other |
| prefix | TEXT | NOT NULL, UNIQUE, 1-3 chars `[A-Z][A-Z0-9]{0,2}` | staff-set ticket prefix; seed: C, V, G, K, O |
| active | INTEGER | NOT NULL DEFAULT 1 | only active reasons are shown at the kiosk |
| sort_order | INTEGER | NOT NULL DEFAULT 0 | |
| created_at | TEXT | NOT NULL | |

### `clinic_settings`

Key/value store (`key` TEXT PK, `value` TEXT NOT NULL). Known keys:

| Key | Default | Meaning |
| ----- | --------- | --------- |
| clinic_timezone | OS timezone on first start (`CLINIC_TZ` env overrides) | IANA zone used for `day`, reports, closing hour |
| operating_hours_open | `08:00` | informational; report "by hour" window |
| operating_hours_close | `18:00` | informational; end-of-day display label |
| appointments_before_walkins | `true` | FR-021 ordering policy (R10) |
| announcements_enabled | `true` | FR-023 server-side mute for the display |

### `meta`

Key/value table holding `revision` (INTEGER): incremented inside every mutating
transaction whose change affects any snapshot or board; transported in SSE events.

### `appointments`

| Column | Type | Constraints | Notes |
| -------- | ------ | ------------- | ------- |
| id | INTEGER | PK | |
| code | TEXT | NOT NULL, UNIQUE, 4-12 chars `[A-Z0-9]` | stored uppercase; kiosk lookup key; auto-generated from visit reason prefix + unique random suffix when omitted |
| scheduled_at | TEXT | NOT NULL | ISO UTC |
| phone | TEXT | NULL, digits only 7-15 | optional; used only for kiosk lookup (FR-005) |
| pet_name | TEXT | NOT NULL, 1-60 chars | |
| owner_name | TEXT | NOT NULL, 1-60 chars | |
| visit_reason_id | INTEGER | NOT NULL REFERENCES visit_reasons(id) | snapshot into ticket at check-in |
| status | TEXT | NOT NULL CHECK IN (`booked`,`checked_in`,`no_show`,`cancelled`) | |
| ticket_id | INTEGER | NULL UNIQUE REFERENCES tickets(id) | set when checked in |
| created_at | TEXT | NOT NULL | |

### `tickets`

| Column | Type | Constraints | Notes |
| -------- | ------ | ------------- | ------- |
| id | INTEGER | PK | |
| day | TEXT | NOT NULL | clinic-local date at creation |
| number | INTEGER | NOT NULL, UNIQUE(day, number), >= 1 | internal clinic-wide daily sequence (ordering/legacy; not displayed) |
| code | TEXT | NOT NULL, UNIQUE(day, code) | ticket number shown/API: visit reason prefix + zero-padded per-reason daily sequence (`G01`, `G100`) |
| type | TEXT | NOT NULL CHECK IN (`walk_in`,`appointment`) | |
| priority | TEXT | NOT NULL DEFAULT `standard` CHECK IN (`standard`,`urgent`) | |
| urgent_reason | TEXT | NULL, 1-200 chars; NOT NULL when priority=`urgent` | FR-015 |
| visit_reason | TEXT | NOT NULL | snapshot of reason name (or appointment's reason) |
| pet_name | TEXT | NOT NULL, 1-60 chars | shown publicly (FR-022) |
| owner_name | TEXT | NOT NULL, 1-60 chars | staff only, never public |
| status | TEXT | NOT NULL CHECK IN (`waiting`,`called`,`in_service`,`completed`,`skipped`,`no_show`,`cancelled`,`on_hold`) | |
| room_id | INTEGER | NULL REFERENCES rooms(id) | current room when called/in_service; NULL on return/hold/skip/no-show |
| appointment_id | INTEGER | NULL REFERENCES appointments(id) | |
| arrival_seq | INTEGER | NOT NULL, UNIQUE | monotonic clinic-wide sequence; immutable |
| created_at | TEXT | NOT NULL | |
| called_at | TEXT | NULL | last call/recall time |
| service_started_at | TEXT | NULL | |
| completed_at | TEXT | NULL | |
| recall_count | INTEGER | NOT NULL DEFAULT 0 | |
| archived_at | TEXT | NULL | set by end-of-day sweep (FR-030) |
| updated_at | TEXT | NOT NULL | |

Indexes: `tickets(day, status)`, `tickets(status)`, `tickets(room_id)`, `tickets(day, number)` (unique above), `tickets(day, code)` (unique above).

### `ticket_counter`

| Column | Type | Notes |
| -------- | ------ | ------- |
| day | TEXT PK | clinic-local date |
| last_number | INTEGER NOT NULL | internal daily `tickets.number` sequence inside `BEGIN IMMEDIATE` |

### `ticket_prefix_counter`

Per-visit-reason ticket code sequence, reset per clinic day.

| Column | Type | Notes |
| -------- | ------ | ------ |
| day | TEXT NOT NULL | clinic-local date |
| prefix | TEXT NOT NULL | visit reason prefix snapshot |
| last_number | INTEGER NOT NULL | next sequence = last_number + 1; code = prefix + zero-padded 2+ digits |

Primary key: `(day, prefix)`.

### `kiosk_requests`

Idempotency keys for `POST /api/kiosk/tickets` (FR-002, R17). Rows older than 24 hours are
pruned by the hourly sweep.

| Column | Type | Constraints | Notes |
| -------- | ------ | ------------- | ------- |
| request_id | TEXT | PK | client-generated UUID v4 sent with the ticket request |
| ticket_id | INTEGER | NOT NULL REFERENCES tickets(id) ON DELETE CASCADE | ticket created by this request |
| created_at | TEXT | NOT NULL | |

### `ticket_events`

Append-only status history per ticket (FR-020). Rows are deleted only when the ticket itself
is deleted by an administrator (FR-032).

| Column | Type | Constraints | Notes |
| -------- | ------ | ------------- | ------- |
| id | INTEGER | PK | |
| ticket_id | INTEGER | NOT NULL REFERENCES tickets(id) ON DELETE CASCADE | |
| action | TEXT | NOT NULL | `created`, `called`, `recalled`, `started`, `completed`, `skipped`, `no_show`, `held`, `returned`, `transferred`, `cancelled`, `priority_changed`, `archived` |
| from_status | TEXT | NULL | |
| to_status | TEXT | NOT NULL | |
| room_id | INTEGER | NULL REFERENCES rooms(id) | room involved in call/transfer |
| actor_user_id | INTEGER | NULL REFERENCES users(id) | NULL for kiosk-originated creation |
| note | TEXT | NULL, <=300 chars | e.g. skip note |
| created_at | TEXT | NOT NULL | |

Index: `ticket_events(ticket_id, id)`.

### `audit_log`

Append-only staff and admin action log (FR-031). No update/delete path; `BEFORE UPDATE` and
`BEFORE DELETE` triggers on the table call `RAISE(ABORT, 'audit_log is append-only')`.
Deleting ticket history (FR-032) leaves audit rows untouched and adds a `tickets_deleted`
entry.

| Column | Type | Constraints | Notes |
| -------- | ------ | ------------- | ------- |
| id | INTEGER | PK | |
| actor_user_id | INTEGER | NULL REFERENCES users(id) | NULL for system actions (archive sweep) |
| action | TEXT | NOT NULL | e.g. `login`, `logout`, `ticket_created`, `ticket_called`, `tickets_deleted`, `room_created`, `settings_updated`, `user_created`, `password_changed` |
| entity_type | TEXT | NOT NULL | `ticket`, `room`, `visit_reason`, `user`, `setting`, `appointment`, `session` |
| entity_id | TEXT | NULL | ID or key as text |
| details | TEXT | NULL | JSON object with action-specific context |
| created_at | TEXT | NOT NULL | |

Index: `audit_log(created_at)`.

## Queue ordering rule (FR-009, FR-014, FR-015, FR-019, FR-021)

Waiting tickets are ordered by:

```text
key(ticket) = (
  priority == 'urgent' ? 0 : 1,
  (priority == 'standard' AND apps_before_walkins == true
     AND type == 'appointment') ? 0 : 1,
  arrival_seq
)
```

- Urgent tickets always precede standard tickets and are FIFO among themselves.
- With `appointments_before_walkins = true` (default), standard appointment tickets precede
  standard walk-ins; with `false`, all standard tickets are FIFO by arrival.
- `arrival_seq` is assigned at creation and never changes, so a ticket returned from
  `skipped`, `no_show`, or `on_hold` rejoins at its original position (Assumptions).
- `archived_at IS NOT NULL` tickets never appear in the active queue.

## Ticket lifecycle state machine

Resolved for reporting: `completed`, `cancelled`, `skipped`, `no_show` (`skipped` and
`no_show` stay returnable to `waiting` while same-day operations continue). Unfinished for
day-end archival and reports (FR-030): `waiting`, `called`, `in_service`, and `on_hold`
tickets remaining from a previous clinic day — the archive sweep sets `archived_at` and keeps
the status; `completed`, `skipped`, `no_show`, and `cancelled` are not archived as unfinished.
Allowed transitions (anything else returns `409 INVALID_TRANSITION`):

| From | Action | To | Allowed roles | Effects and rules |
| ------ | -------- | ---- | --------------- | ------------------- |
| waiting | call (via call-next) | called | receptionist, clinical, admin | assigns active `room_id`; sets `called_at`; room occupied → `409 ROOM_OCCUPIED` unless `confirmOccupied: true` |
| waiting | priority_changed | waiting | receptionist, clinical, admin | `urgent` requires `urgent_reason`; `standard` clears it; logged |
| waiting | cancel | cancelled | receptionist, admin | |
| called | recall | called | receptionist, clinical, admin | `recall_count += 1`, refreshes `called_at` (moves ticket to top of the public called list and re-triggers the chime and announcement — FR-014, FR-023); room unchanged |
| called | start | in_service | receptionist, clinical, admin | sets `service_started_at` |
| called | skip | skipped | receptionist, clinical, admin | optional note; clears `room_id` |
| called | no_show | no_show | receptionist, clinical, admin | clears `room_id` |
| called | hold | on_hold | receptionist, clinical, admin | clears `room_id` |
| called | transfer | called (new room) | receptionist, clinical, admin | target room active; occupied rule applies |
| called | cancel | cancelled | receptionist, admin | |
| called / in_service | transfer | unchanged (new room) | clinical, admin (`in_service`); receptionist, clinical, admin (`called`) | target room active; occupied rule applies; history preserved |
| in_service | complete | completed | clinical, admin | sets `completed_at` |
| on_hold | return | waiting | receptionist, clinical, admin | keeps priority and `arrival_seq` |
| skipped / no_show | return | waiting | receptionist, clinical, admin | keeps priority and `arrival_seq` |
| on_hold | cancel | cancelled | receptionist, admin | |
| waiting / called / in_service / on_hold | (archive sweep) | same status + `archived_at` | system | only tickets from a previous `day`; FR-030 |

Explicitly not allowed: any automatic transition on a timer (FR-013, clarified — no auto
no-show/skip); any transition from `completed` or `cancelled`; calling a specific ticket
other than the first in queue order (the only call action is call-next, R9).

## Wait estimate inputs (FR-004, R11)

- `position` = 1 + number of waiting tickets whose ordering key precedes this ticket.
- `avg_service_minutes` = mean `(completed_at - service_started_at)` of the 20 most recent
  tickets with status `completed`; default `15` when fewer than 3 completed samples.
- `effective_ahead = ceil((position - 1) / max(1, active_room_count))`.
- `wait_minutes = effective_ahead * avg_service_minutes` (0 for position 1).
- Exposed as `estimatedWait: { minMinutes, maxMinutes }` = `[max(0, floor(0.75 * w / 5) * 5),
  ceil(1.25 * w / 5) * 5]` (0-0 when w = 0). Rounding widens each bound by at most 5 minutes,
  so the range width never exceeds 50% of its midpoint plus 10 minutes (FR-004, SC-010).
- Position and estimate are recomputed on every snapshot fetch; the kiosk ticket-issued
  screen and the "Check my ticket" view refetch on each SSE `change`, within 2 s (SC-010).

## Validation rules (derived from FRs)

- Names (`pet_name`, `owner_name`, `display_name`): trimmed, 1-60 chars, no control chars.
- `visit_reason`: must be the name of an existing visit reason (active at ticket creation).
- `room_id` on call/transfer: room exists and `active = 1`.
- Appointment check-in: exactly one of `code` (normalized uppercase) or `phone` (digits,
  7-15) provided; appointment must be `booked`; otherwise `404 APPOINTMENT_NOT_FOUND` or
  `409 APPOINTMENT_ALREADY_CHECKED_IN`. Phone match selects the earliest `booked`
  appointment scheduled for today, else the earliest future `booked` one.
- `urgent_reason`: required 1-200 chars when marking urgent; optional removal returns the
  ticket to `standard` and clears the reason; allowed only while `waiting`.
- Kiosk ticket creation requires `requestId` (UUID v4, 36 chars); a repeated `requestId`
  returns the originally created ticket instead of creating another (FR-002, R17).
- Appointments (staff): creating requires a unique uppercase 4-12 char `code`, `scheduledAt`,
  an existing active visit reason, names, and optional phone (digits 7-15); status changes
  are only `booked` → `no_show` or `booked` → `cancelled`.
- Room occupancy check on call and transfer looks at other tickets in the target room with
  status `called` or `in_service`, excluding the ticket being transferred itself. Queue
  snapshots expose each room's `activeTickets` list (its called or in-service tickets in call
  order); it holds more than one entry only after a confirmed occupied-room assignment.
- Last-active guards: deactivating or deleting the last active administrator, room/counter,
  or visit reason returns `409 LAST_ADMIN`, `409 LAST_ROOM`, or `409 LAST_REASON` (FR-021).
- Role permission matrix, error envelope, and status codes: see
  [contracts/rest-api.md](./contracts/rest-api.md).

## Public exposure rule (FR-022, FR-024)

Public board data contains only: ticket `number` (the ticket code), `pet_name`, called ticket's `room` name,
and call timestamps for display ordering. Never `owner_name`, `visit_reason`,
`urgent_reason`, `phone`, appointment `code`, or ticket/user IDs.

The kiosk status lookup (`GET /api/kiosk/tickets/{number}` by ticket code, case-insensitive)
contains only: `number`,
`status`, `position` and `estimatedWait` (waiting only), `roomName` (called or in service
only). It never contains pet names, owner names, visit reason, or IDs.

## Backups (FR-033)

A copy of `data/vetq.db` is written to `data/backups/vetq-YYYY-MM-DD.db` at server startup
and every 24 hours (same-day copies replaced), keeping the 14 most recent daily files.
The restore procedure is documented in `README.md` and verified by an integration test
(SC-013). No scheduled deletion or anonymization of ticket history exists (FR-032).
