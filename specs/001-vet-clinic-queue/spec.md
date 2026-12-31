# Feature Specification: Vet Clinic Queue Management System

**Feature Branch**: `001-vet-clinic-queue`

**Created**: 2026-12-30

**Status**: Draft

**Input**: User description: "i want to build a queing system for a vet clinic. i want its features to be full packed but at the same time easy for end users to use and understand. i want it to be optimized for both landscape and portrait touch screen monitors."

## Clarifications

### Session 2026-12-30

- Q: How should the required "visit reason" be entered at the kiosk? → A: Selected from a fixed, staff-managed list of reasons, not typed free text.
- Q: What happens when a ticket is assigned to a room/counter that already has a ticket in service? → A: The system warns and requires staff confirmation; exceptions are allowed.
- Q: How does a called ticket become a no-show when the visitor does not respond? → A: Staff decide manually after recalling; the system never auto-marks a ticket skipped or no-show.
- Q: What identifying information may the public screen show alongside a called ticket number? → A: Ticket number plus the pet's name; owner names are never shown publicly, and audio announces ticket number and room only.
- Q: How long should personal details on past tickets be kept? → A: Indefinitely — full ticket history with names and visit reason is retained until an administrator deletes it.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Walk-in visitor takes a ticket (Priority: P1)

A pet owner walks into the clinic without an appointment, approaches the touch-screen kiosk, and
takes a queue ticket in a few taps. The kiosk shows their ticket number, their place in line,
and an estimated wait. They can check their ticket status later at the kiosk.

**Why this priority**: This is the core of the product. Without self-service ticketing the
clinic cannot run a digital queue; on its own it already replaces paper tickets and the
"who was next?" question at the front desk.

**Independent Test**: From an idle kiosk, a first-time visitor can obtain a ticket in at most
three taps without staff help, and the ticket number, position, and estimated wait are
displayed. Repeating the flow produces a new unique ticket each time.

**Acceptance Scenarios**:

1. **Given** the kiosk is idle at its home screen, **When** a visitor completes the walk-in
   flow, **Then** the system issues the next sequential ticket number and displays it with
   position in line and estimated wait.
2. **Given** a visitor is partway through the flow, **When** they choose cancel/back or the
   screen is idle for 60 seconds, **Then** the session ends without issuing a ticket and the
   kiosk returns to the home screen.
3. **Given** tickets already exist in the queue, **When** a new ticket is issued, **Then** it
   appears behind all existing tickets of equal priority and the position of existing tickets
   does not change.

---

### User Story 2 - Staff calls the next visitor (Priority: P1)

A receptionist or clinical staff member opens the staff console, sees who is waiting in order,
calls the next ticket, and sends that visitor to a specific examination room or service counter.
They mark the visit as started and, later, as completed. If the visitor does not respond, staff
recall the ticket or skip it and move on.

**Why this priority**: The kiosk is useless unless staff can advance the queue. Together with
Story 1 it forms the minimum viable product: visitors get numbered tickets and staff call them
in order.

**Independent Test**: With tickets waiting, a signed-in staff member calls the next ticket to a
chosen room in at most two actions; the ticket leaves the waiting list and shows as "called" in
the console; the staff member can then mark it in service and completed, or recall/skip it.

**Acceptance Scenarios**:

1. **Given** tickets are waiting, **When** staff choose "call next" and pick a room, **Then**
   the highest-priority longest-waiting ticket is called, assigned to that room, and its status
   becomes "called" with a timestamp.
2. **Given** a called ticket's visitor does not arrive, **When** staff recall it, **Then** the
   call is repeated and the status remains "called".
3. **Given** a called ticket's visitor does not appear after recall, **When** staff mark it
   "no-show", **Then** it leaves the waiting/called lists and can later be returned to the
   queue if the visitor shows up.
4. **Given** two staff members view the queue at the same time, **When** both attempt to call
   the next ticket simultaneously, **Then** exactly one of them receives the ticket and the
   other sees the updated queue.

---

### User Story 3 - Public now-serving display with audio calls (Priority: P2)

Everyone in the waiting room can see a large public screen showing which ticket numbers are
currently being called and which room each should go to, along with the next tickets in line.
An audible chime and spoken announcement accompany each call.

**Why this priority**: Visitors waiting in the room need to know when it is their turn without
crowding the front desk; it makes the queue self-explanatory and reduces noise.

**Independent Test**: Calling a ticket from the staff console updates the public display to show
the ticket number and room, and triggers an audible chime and spoken announcement within
seconds.

**Acceptance Scenarios**:

1. **Given** the public display is running, **When** staff call a ticket, **Then** the display
   shows the ticket number and assigned room as "now serving" within 2 seconds and plays the
   announcement.
2. **Given** the public display shows called and next tickets, **When** a visitor looks at it,
   **Then** no private information beyond the ticket number and the pet's name is shown.
3. **Given** the display has more calls than fit on screen, **When** additional tickets are
   called, **Then** the most recent calls remain visible and the oldest drop off.

---

### User Story 4 - Priority handling and appointment check-in (Priority: P2)

A pet with an urgent condition arrives and staff mark its ticket as urgent so it is seen ahead
of routine walk-ins. Visitors with an existing appointment check in at the kiosk with their
appointment code or registered phone number and are placed according to the clinic's
appointment policy.

**Why this priority**: Real clinics mix walk-ins, booked appointments, and urgent cases. Without
this distinction staff would have to manage exceptions outside the system (paper notes, verbal
announcements), which undermines the queue's accuracy.

**Independent Test**: Marking a waiting ticket urgent moves it ahead of standard waiting tickets
but behind earlier urgent tickets. An appointment visitor checks in with their code and receives
a ticket flagged as an appointment, ordered per clinic policy.

**Acceptance Scenarios**:

1. **Given** standard tickets are waiting, **When** staff mark a waiting ticket urgent with a
   reason, **Then** it is ordered ahead of all standard tickets and after any earlier urgent
   tickets, and the urgent reason is visible to staff.
2. **Given** an appointment visitor enters a valid appointment code or registered phone number,
   **When** they confirm check-in, **Then** a ticket flagged as an appointment is issued and
   ordered according to the clinic's configured policy.
3. **Given** an appointment visitor enters a code or phone number that matches no booked
   appointment, **When** they submit it, **Then** the kiosk offers to take a regular walk-in
   ticket instead.

---

### User Story 5 - Touch interface works in landscape and portrait (Priority: P2)

The kiosk and public display are mounted on touch screens that may be landscape or portrait.
Every screen adapts its layout automatically, with large, clearly labelled controls that a
first-time visitor can understand without instructions.

**Why this priority**: Portrait and landscape monitors are already part of the stated goal, and
a kiosk that clips controls or shows tiny buttons in one orientation fails the "easy to use"
requirement for a large part of the audience.

**Independent Test**: On the same device or two test devices, rotate through landscape and
portrait; every kiosk and display screen shows all controls reachable, no clipping or overlap,
meets touch-target and contrast standards, and keeps an in-progress kiosk session alive.

**Acceptance Scenarios**:

1. **Given** any kiosk or display screen, **When** the viewport is landscape (1920x1080) or
   portrait (1080x1920), **Then** all content fits without horizontal scrolling, clipping, or
   overlap.
2. **Given** a visitor is midway through check-in, **When** the screen is rotated, **Then** the
   layout rearranges and the visitor's entered information is preserved.
3. **Given** a visitor stands in front of the kiosk, **When** they see any interactive control,
   **Then** its touch target is at least 9 mm (48 px) across and it has a plain-language label
   with an icon.

---

### User Story 6 - Multi-room routing and ticket transfer (Priority: P3)

A clinic has several rooms or counters (e.g., triage, consultation, vaccination, grooming).
Staff can assign any ticket to any active room and transfer a called or in-service ticket to
another room without losing its place in the visit history.

**Why this priority**: Larger clinics route animals through several stations; it is valuable
once the basic queue is in use, but single-room clinics can operate without it.

**Independent Test**: With at least two rooms configured, call a ticket to room A, then
transfer it to room B; the ticket shows room B on the console and public display, and its
history still shows room A and all timestamps.

**Acceptance Scenarios**:

1. **Given** rooms A and B are active, **When** staff transfer an in-service ticket from A to
   B, **Then** the ticket's current room becomes B and its earlier timestamps are preserved.
2. **Given** a room is deactivated, **When** staff view room choices, **Then** the inactive
   room is no longer offered, while tickets already served there remain in history.

---

### User Story 7 - Daily reports and operational insights (Priority: P3)

The clinic manager views a daily summary of how the queue performed: how many tickets were
issued, completed, skipped, or missed; average wait time and average service time; breakdown by
room/counter and by hour. Reports can be filtered by date range and exported.

**Why this priority**: Reporting turns the queue data into staffing and scheduling insight, but
it is not needed to run the queue day to day.

**Independent Test**: After a day with known ticket outcomes, open the daily summary; every
count and average matches the known outcomes, and exporting produces a file with the same rows.

**Acceptance Scenarios**:

1. **Given** a completed clinic day, **When** the manager opens the daily summary, **Then** the
   ticket counts (issued, completed, skipped, no-show, cancelled, and unfinished) and average
   wait and service times match the recorded ticket history.
2. **Given** a date range, **When** the manager exports the report, **Then** a CSV file is
   produced containing one row per ticket with its dates, outcomes, room, and timing values.

---

### Edge Cases

- Visitor walks away from the kiosk mid-check-in: after 60 seconds of inactivity the session is
  discarded, no ticket is issued, and the kiosk returns to the home screen.
- A visitor is called, does not respond, is skipped, and returns later: no automatic timer
  changes the ticket's status; it stays "called" until staff act. Staff can return the skipped
  or no-show ticket to the queue; it rejoins at its original priority and arrival time
  (or is flagged as returning; see Assumptions).
- A pet with an urgent condition arrives while many standard tickets wait: its ticket moves
  ahead of all standard tickets but stays behind earlier urgent tickets (first-in, first-out
  among urgent).
- Two kiosks issue tickets at the same instant: both receive distinct sequential numbers and
  neither is lost.
- Two staff call the next ticket simultaneously: one ticket is assigned once; the other staff
  member sees the refreshed queue.
- Staff assign a ticket to a room/counter that already has an in-service ticket: a warning is
  shown and the assignment proceeds only after explicit confirmation.
- An appointment visitor arrives late, after their scheduled slot: they can still check in;
  staff can reprioritize the ticket manually.
- The kiosk, display, or server loses network connectivity, stops, or restarts mid-day: no
  issued ticket or status is lost, other screens keep operating, and affected screens show a
  clearly labelled reconnecting state and resynchronize when connectivity returns.
- A visitor double-taps the confirm button or the kiosk retries a request: only one ticket is
  issued.
- The kiosk cannot reach the server or a check-in is rejected: the kiosk shows a plain-language
  message (e.g., "Please ask staff") and issues no ticket; after a rejected submission it
  returns to the previous step with the entered information still available.
- A staff console loses its connection mid-action: the action either completes fully on the
  server or not at all; the console becomes read-only with a reconnecting state until it
  resynchronizes.
- No rooms or visit reasons are available (setup incomplete): screens show a plain-language
  message explaining that setup is needed instead of an error.
- The queue is empty: the kiosk shows "You are next" immediately after ticketing; the display
  shows a friendly "no one waiting" state instead of blank space; the staff console shows an
  empty-queue state and "Call next" is unavailable.
- The last tickets of the day remain waiting or in service at closing: they are archived as
  unfinished for reporting and are not carried into the next day automatically.
- Text or names longer than a control can show: labels wrap or shorten gracefully without
  breaking layout in either orientation.
- A visitor or staff member requires larger text or higher contrast: the interface maintains
  WCAG 2.1 AA contrast and readable sizes; the public display is legible from at least 3 m.

## Requirements *(mandatory)*

### Functional Requirements

#### Visitor ticketing (kiosk)

- **FR-001**: The kiosk MUST open on a simple home screen dominated by one primary action
  ("Take a ticket") and MUST return to that screen after 60 seconds of inactivity or when a
  visitor finishes or cancels.
- **FR-002**: A walk-in visitor MUST be able to obtain a ticket in no more than 3 taps, where
  a tap is an activation of an on-screen control outside the on-screen keyboard: starting the
  flow, choosing the visit reason, and confirming the ticket. Keystrokes on the on-screen
  keyboard (including its own next/done keys) are not counted as taps. The flow MUST be
  idempotent: a repeated confirmation or retried request MUST issue at most one ticket.
- **FR-003**: The system MUST issue ticket numbers that combine the visit reason's staff-set
  prefix with a zero-padded sequence per visit reason per clinic day (e.g., G01, G02, G100).
  Ticket numbers MUST be unique within a clinic day and remain unique when several kiosks
  issue tickets simultaneously. A clinic day is the calendar date in the clinic's configured
  timezone; each visit reason's sequence resets when that date changes.
- **FR-004**: After issuing a ticket, the kiosk MUST display the ticket number in large,
  high-contrast type together with the visitor's position in line and an estimated wait shown
  as an approximate range. Position in line is 1 plus the number of waiting tickets that
  precede this ticket in queue order. The wait range MUST be no wider than 50% of its midpoint
  plus 10 minutes, and MUST refresh whenever the queue changes. The kiosk
  home screen MUST also offer a "Check my ticket" action where a visitor enters their ticket
  number on an on-screen alphanumeric keypad and sees the ticket's current status: waiting with position
  and estimated wait, called with room, in service, on hold, completed, skipped, no-show, or
  cancelled.
- **FR-005**: Visitors MUST be able to check in for an existing appointment using an
  appointment code or the phone number registered for the booking. Staff with the receptionist
  or administrator role MUST be able to create, view, cancel, and mark no-show appointments
  (each with a unique code, scheduled time, optional phone number, pet and owner names, and
  visit reason). Appointment codes MUST be generated automatically from the visit reason
  (unique uppercase letters and digits) unless an explicit unique code is supplied for an
  imported booking. When several booked appointments match one phone number, the system MUST use
  the earliest appointment scheduled for today, or else the earliest upcoming booked
  appointment. A phone number used for lookup MUST come from the appointment record created by
  staff; walk-in check-in never collects contact details. An appointment can be checked in
  exactly once; a second attempt MUST be rejected with a clear message.
- **FR-006**: At check-in the kiosk MUST collect the visit reason, the pet's name, and the
  owner's name; the visit reason MUST be chosen from an administrator-managed list of reasons
  (e.g., consultation, vaccination, grooming, check-up, other), not typed as free text. The
  kiosk MUST NOT require a phone number, email address, or other contact details from walk-in
  visitors.
- **FR-007**: The kiosk MUST NOT require a physical keyboard; any text entry MUST use an
  on-screen keyboard, and optional questions MUST be skippable.
- **FR-008**: Every kiosk step MUST present one clear primary action in plain language paired
  with an icon, and MUST offer a visible cancel/back action that discards the session without
  issuing a ticket.

#### Queue model and staff console

- **FR-009**: The system MUST organize all waiting tickets in a single clinic-wide queue,
  ordered by: urgent tickets first (first-in, first-out among urgent), then appointment
  tickets ahead of walk-ins while the appointment-first setting is enabled, then arrival order
  (earliest first). Staff assign any ticket to any active room/counter.
- **FR-010**: Staff MUST authenticate before using the staff console, with access controlled
  by role. Receptionists may add walk-ins, call next, recall, skip, mark no-show, hold,
  return to queue, mark a called visitor as arrived (start service), transfer called tickets,
  cancel tickets, mark priority, and manage appointments; clinical staff may call next,
  recall, skip, mark no-show, hold, return to queue, start and complete service, transfer
  called or in-service tickets, mark priority, and view the queue, history, and reports;
  administrators may perform all queue actions and manage rooms, visit reasons, users,
  settings, audit log, and history deletion. Viewing the queue, ticket history, and reports
  is available to all three roles. Staff sessions MUST expire after 12 hours of inactivity
  and MUST end on explicit sign-out; passwords MUST be at least 8 characters and stored only
  as salted hashes; repeated failed sign-in attempts MUST be throttled.
- **FR-011**: The staff console MUST show the live queue in the order defined by FR-009, with
  ticket number, pet and owner names, visit reason, appointment flag, wait duration, and
  current status.
- **FR-012**: Staff MUST be able to call the next ticket and assign it to a room or counter in
  no more than 2 actions. If the chosen room/counter already has a called or in-service
  ticket, the system MUST show a warning and require explicit confirmation before assigning.
- **FR-013**: The system MUST support the ticket lifecycle: waiting, called, in service,
  completed, plus skipped, no-show, cancelled, and on-hold states. Skipped, no-show, and
  cancelled states MUST be entered only by explicit staff action; the system MUST NOT change
  a ticket to those states automatically on a timer. Staff with the receptionist or
  administrator role MUST be able to cancel a ticket in the waiting, called, or on-hold state.
- **FR-014**: Staff MUST be able to recall a called ticket and MUST be able to return a skipped
  or no-show ticket to the queue if the visitor returns. A recall MUST repeat the ticket's
  chime and spoken announcement, move it to the top of the public display's called list with
  the new call time, and increase its recorded recall count.
- **FR-015**: Staff MUST be able to mark any waiting ticket urgent with a recorded reason and
  MUST be able to return an urgent waiting ticket to standard priority; urgent marking
  applies only while the ticket is waiting. Urgent tickets MUST be ordered ahead of standard
  tickets and first-in, first-out among themselves.
- **FR-016**: When two staff attempt to call the same next ticket simultaneously, the system
  MUST assign it to exactly one of them and refresh the queue for the other.
- **FR-017**: Staff MUST be able to add a walk-in ticket directly from the staff console.
- **FR-018**: Staff MUST be able to transfer a called or in-service ticket to another active
  room/counter without losing its timestamps or history. If the target room/counter already
  has another called or in-service ticket, the same warning-and-confirmation rule as FR-012
  MUST apply.
- **FR-019**: Staff MUST be able to place a called ticket on hold and return it to the queue
  at its original priority and arrival position, the same rule as a returned skipped or
  no-show ticket.
- **FR-020**: Staff MUST be able to view the full history of the day's tickets, including
  creation, call, service-start, and completion timestamps and every status change.
- **FR-021**: Administrators MUST be able to manage rooms/counters (create, rename,
  deactivate), staff accounts and roles, the list of visit reasons offered at the kiosk
  (including a unique ticket-number prefix per reason), and
  clinic settings including operating hours and whether appointments are served before
  walk-ins. By default appointments are served before walk-ins. First-start setup MUST allow
  creating the first administrator, and the system MUST come with at least one active
  room/counter and a default list of visit reasons. Administrators MUST NOT be able to
  deactivate the last active administrator account, the last active room/counter, or the last
  active visit reason.

#### Public display and announcements

- **FR-022**: The public display MUST show up to the 5 most recently called tickets (newest
  first) together with their destination room/counter, and up to the 5 next tickets waiting
  in queue order, exposing no details beyond the ticket number and the pet's name (e.g.,
  "Ticket G01 — Luna → Room 2"); owner names MUST NOT appear on the public display. Older calls
  drop off the display once the limit is exceeded.
- **FR-023**: Each call or recall MUST play once a chime followed by a spoken announcement of
  the ticket number and room in English on the clinic's announcement device, with
  configurable volume or mute. Announcements MUST NOT speak pet or owner names. When audio is
  muted or speech output is unavailable, the visual display MUST still show the call and
  indicate that audio is muted or unavailable.
- **FR-024**: Pet owners MUST be notified when their turn is near through in-clinic channels
  only — the kiosk "Check my ticket" status view (showing only ticket number, status,
  position, and room, never names), the public display, and audio announcements; the system
  MUST NOT send SMS or other remote messages.

#### Orientation, touch, and accessibility

- **FR-025**: All visitor-facing screens (kiosk and public display) MUST adapt automatically to
  both landscape and portrait orientations, including when orientation changes mid-session,
  with no content clipped, overlapped, or unreachable.
- **FR-026**: Every interactive control on visitor-facing screens MUST have a touch target of
  at least 9 mm (48 px on a standard display) with clear spacing, and text and contrast MUST
  meet WCAG 2.1 AA; public display text MUST be legible from at least 3 m. Status MUST be
  conveyed by text or icon as well as colour, form fields MUST have programmatic labels,
  focus MUST be visible, and reduced-motion settings MUST be respected. Staff and admin
  screens MUST be keyboard-operable, responsive down to tablet sizes, and provide the same
  touch-target minimum on touch devices; the dual-orientation kiosk/display layout
  requirement (FR-025) does not apply to staff/admin screens.

#### Reporting and data integrity

- **FR-027**: Staff and administrators MUST be able to view a daily summary containing tickets
  issued, completed, skipped, no-show, cancelled, and unfinished (not in a terminal state by
  the end of the clinic day, including archived tickets), average wait time, average service
  time, and breakdowns by room/counter and by hour.
- **FR-028**: Reports MUST be filterable by an inclusive clinic-local date range (both the
  from date and the to date are included) and exportable as CSV. The CSV MUST contain one row
  per ticket with: day, number, type, priority, visit reason, pet name, owner name, status,
  room, creation, call, service-start and completion timestamps, wait minutes, and service
  minutes.
- **FR-029**: Issued tickets and their state MUST persist across screen restarts, server
  restarts, or network interruptions, and all devices MUST resynchronize to the same queue
  state when connectivity returns. Screens MUST NOT queue or retry staff actions while
  disconnected; a disconnected screen is read-only and shows a reconnecting state until it
  resynchronizes.
- **FR-030**: Unfinished tickets from a previous clinic day (any ticket not completed, skipped,
  no-show, or cancelled) MUST be archived for reporting and MUST NOT carry into the next
  day's queue automatically.
- **FR-031**: The system MUST keep an audit log of staff actions (calls, recalls, skips,
  transfers, status changes, settings changes) with the acting staff member and time.
- **FR-032**: The system MUST retain ticket history — including pet and owner names and visit
  reason — indefinitely by default. Records MUST NOT be automatically deleted or anonymized.
  Administrators MUST be able to delete an individual ticket or all tickets before a chosen
  date; deletion MUST require an explicit confirmation step, MUST remove the selected tickets
  and their history events, and MUST leave the audit log intact with a record of the
  deletion.
- **FR-033**: The system MUST operate fully on the clinic's local network without internet
  access and MUST write a daily backup copy of all stored data, keeping at least the 14 most
  recent daily backups, with a documented restore procedure.

### Key Entities *(include if feature involves data)*

- **Ticket**: A visitor's place in the queue. Has a unique daily number (visit-reason prefix
  plus daily per-reason sequence), type (walk-in or
  appointment), priority (standard or urgent with reason), visit reason, pet name (shown on
  the public display) and owner name (visible to staff only), current status, assigned
  room/counter, and timestamps for creation, calls, service start, completion, and every
  status change.
- **Visitor/Pet record**: Minimal identity associated with tickets — pet name and owner name,
  plus visit reason; walk-in visitors have no stored contact details.
- **Appointment**: A booking reference with appointment code, scheduled time, optional phone
  number used only for check-in lookup, and visitor/pet details; can be checked in exactly
  once and becomes a ticket.
- **Room/Counter**: A service location with a name, optional type, active flag, and its active
  tickets (called or in service; normally at most one); assigning another ticket to an
  occupied room requires staff confirmation.
- **Staff User**: A person who operates the queue, with a name, role, credentials, and
  permissions.
- **Queue**: The ordered list of waiting tickets, ordered by the queue rules in FR-009.
- **Clinic Settings**: Operating hours, visit reason list, appointment-versus-walk-in policy,
  announcement options, and display configuration.
- **Daily Summary and Audit Entry**: Aggregated counts and timing metrics for reporting, and the
  append-only record of staff actions used for accountability and reconciliation.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In usability testing, at least 90% of first-time visitors obtain a walk-in ticket
  without staff help in 30 seconds or less using at most 3 taps outside the on-screen keyboard.
- **SC-002**: Staff can call the next visitor and assign a room in at most 2 actions, 100% of
  observed calls.
- **SC-003**: A status change made on the staff console appears on every kiosk and public
  display within 2 seconds on the clinic network.
- **SC-004**: Across a clinic day of at least 150 tickets, zero tickets are lost, duplicated,
  or left without a final outcome or a waiting status.
- **SC-005**: Every kiosk and public display screen is fully usable with no clipped or hidden
  controls in both landscape (1920x1080) and portrait (1080x1920) orientations.
- **SC-006**: Ticket numbers and room names on the public display are legible from 3 m in both
  orientations.
- **SC-007**: Daily summary figures (issued, completed, skipped, no-show, cancelled,
  unfinished, average wait, average service time) reconcile 100% with the audit log and
  ticket history for any date range.
- **SC-008**: At least 90% of surveyed visitors agree the kiosk is easy to use on the first
  try.
- **SC-009**: After any single screen or server restart, or a network interruption of up to
  5 minutes, 100% of tickets and statuses are preserved and all screens show identical queue
  state once connectivity returns.
- **SC-010**: Every displayed estimated wait range is no wider than 50% of its midpoint plus
  10 minutes, and updates within 2 seconds of any queue change.
- **SC-011**: A daily summary, a 12-month summary, and a CSV export for a 12-month range each
  complete in under 2 seconds for a clinic issuing 150 tickets per day.
- **SC-012**: Every staff action recorded in the audit log reconciles 100% with ticket history
  changes; after an administrator deletes ticket history, the deleted tickets are absent from
  every view and the deletion appears in the audit log.
- **SC-013**: A backup copy is produced at least once every 24 hours, and restoring the most
  recent backup recovers 100% of tickets and settings present at backup time.

## Traceability

Every functional requirement maps to at least one user story and at least one success
criterion, and every success criterion is backed by a user story.

| User story | Functional requirements | Success criteria |
| --- | --- | --- |
| US1 Walk-in visitor takes a ticket | FR-001–FR-008 | SC-001, SC-005, SC-008, SC-010 |
| US2 Staff calls the next visitor | FR-009–FR-017, FR-019, FR-020 | SC-002, SC-004 |
| US3 Public now-serving display | FR-022–FR-024 | SC-003, SC-006, SC-010 |
| US4 Priority and appointment check-in | FR-005, FR-009, FR-015, FR-021 | SC-004, SC-010 |
| US5 Landscape and portrait touch | FR-025, FR-026 | SC-005, SC-006 |
| US6 Multi-room routing and transfer | FR-018, FR-021 | SC-004 |
| US7 Daily reports and insights | FR-027, FR-028, FR-031, FR-032 | SC-007, SC-011, SC-012 |
| Cross-cutting: persistence, archival, backup | FR-029, FR-030, FR-033 | SC-009, SC-013 |

## Assumptions

- One clinic location with one waiting room; several rooms or counters may exist.
- The clinic already has touch-screen kiosk/display monitors (mounted landscape or portrait)
  and network-connected staff computers or tablets on a local network; brief interruptions
  (up to 5 minutes, SC-009) are tolerated and screens resynchronize afterward, and no
  internet connection is required at runtime.
- Interface language is English only for the first release.
- The system is standalone: appointments are entered manually or imported from a list; no
  integration with existing practice-management, billing, or booking software is assumed, and
  online booking, payments, medical records, and telehealth are out of scope.
- Ticket numbers use a staff-set visit-reason prefix with a per-reason sequence that resets
  each clinic day; numbering is shared across the clinic, not per room.
- Clinic staff are trained and have individual accounts; visitors do not create accounts.
- Personal data is kept minimal — pet name, owner name, and visit reason — visible only to
  signed-in staff; public displays expose only ticket numbers and pet names, and owner names
  are never shown publicly.
- Visitors wait in the clinic: notifications are in-clinic only (kiosk, public display,
  audio); no SMS or other remote messages are sent.
- Ticket history and personal details are retained indefinitely until an administrator deletes
  them; no automatic purge or anonymization is performed.
- Estimated wait times are computed from recent clinic throughput and shown as approximate
  ranges, not guarantees.
- Returning a skipped, no-show, or on-hold ticket puts it back at its original priority and
  arrival time, so it is served next among tickets of equal priority.
- "Full-featured" for this release means: kiosk ticketing, appointment check-in, urgent
  priority handling, staff queue console, public display with audio announcements,
  orientation-adaptive touch interfaces, multi-room routing and transfers, and daily reports.
