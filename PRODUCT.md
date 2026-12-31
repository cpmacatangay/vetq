# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Existing codebase: Node.js 26 + TypeScript server (Fastify, built-in SQLite, SSE) and React 19 + Vite client, plain CSS token system, Playwright E2E and Vitest tests; bundled offline Archivo and Courier Prime webfonts and local Kokoro TTS model.

## Users

- **Vet clinic receptionists and clinical staff** working a full clinic day at a desk or tablet; they call the next visitor, start/complete visits, recall or skip no-shows, manage appointments, and check reports.
- **Clinic administrators** configuring rooms, visit reasons and ticket prefixes, users, settings, audit log and history deletion.
- **Visitors and pet owners** in the waiting room using a touch kiosk (walk-in ticket, appointment check-in, ticket status) and watching a public display with audio calls.
- **Clinic manager** reviewing the daily and date-range summary.

## Product Purpose

VetQ is a self-hosted, clinic-local queue management system for one veterinary clinic. It replaces paper tickets and verbal "who's next?" calls with a numbered queue (visit-reason prefixes such as `G01`), a staff console, a public now-serving display with chime + spoken announcement, and daily/range reporting. Success means visitors get a ticket in three taps, staff call the next visitor in at most two actions, every screen stays in sync in under two seconds, and no ticket or status is lost across restarts or network interruptions.

## Positioning

Runs entirely on the clinic's local network with one Node process and one SQLite file: touch kiosk, staff console, public display, offline Kokoro speech, reports and backup in a single product, with no cloud account, no internet dependency at runtime and no per-seat service.

## Operating Context

- One clinic, one waiting room, up to 10 rooms/counters and ~150 tickets per clinic day.
- Kiosk and display run on Chromium touch monitors in landscape (1920×1080) and portrait (1080×1920); staff/admin use desktop or tablet.
- Staff accounts are local; first administrator is created via `npm run create-admin`.
- Ticket numbering resets per visit reason each clinic day; unfinished previous-day tickets are archived by the hourly sweep.
- Audio: Web Audio chime followed by a server-synthesized Kokoro-82M WAV (`Ticket G01, Room 1`), with browser speech synthesis fallback; `--autoplay-policy=no-user-gesture-required` or `npm run display` removes the gesture requirement.

## Capabilities and Constraints

- Kiosk: 3-tap walk-in flow, admin-managed visit reasons with unique prefixes, walk-in/appointment check-in by appointment code or phone, idempotent submission, alphanumeric "Check my ticket" keypad, 60-second idle reset.
- Staff: call/recall/skip/no-show/hold/return/cancel/priority (urgent reason), start ("Visitor arrived — start service") and complete, room transfers with occupied-room confirmation, walk-ins, appointments, daily/range reports and CSV export, day history with event timestamps.
- Admin: rooms, visit reasons and prefixes, users/roles, clinic settings (timezone, hours, appointment ordering, announcements), audit log, single-ticket delete and purge-before-date with confirmation.
- Public display: most recent called tickets + next waiting, public fields only (number, pet name, room), no owner names; chime and spoken number + room only.
- Data: SQLite WAL persistence, append-only audit log, indefinite ticket history until admin deletion, 14 daily backups with restore runbook, every change validated at the REST boundary.
- Constraints: offline runtime, Node 26, Chromium, clinic LAN; no internet required except one-time `npm run setup-tts` model download and `npm ci`.

## Brand Commitments

- Name: **VetQ** (Vet Queue); a steady, plain-spoken queue for a neighbourhood vet clinic.
- Product mark: stamped paw mark beside the VetQ wordmark, stamp red on card stock and ochre on the cabinet.
- Visual direction: the "Record card" system: deep cabinet-blue chrome holding buff card stock, Archivo for display and interface text, Courier Prime for tab labels, room plates, timestamps, keypad display and raw audit JSON, coloured index tabs for ticket prefixes and rubber-stamp status marks.
- Voice: plain, reassuring, specific; labels name the action; no alarmist, cute or jokey tone.

## Evidence on Hand

- No marketing photographs, customer quotes, press or real clinic branding assets are supplied; the app is a working product UI and shows its own real interface content.
- Sample development accounts exist only in the local dev database; automated tests cover 213 unit tests and 40 Playwright scenarios across landscape/portrait and tablet.

## Product Principles

1. **The waiting room stays calm** — one obvious next action per screen, large touch targets, readable type, colour reserved for state, ticket data and the active edge.
2. **Everyone sees the same truth** — SSE revision sync, server-authoritative queue state, no queued offline actions.
3. **The ticket is the contract** — prefixed ticket codes, explicit lifecycle transitions, timestamps and audit trail for every change.
4. **Local by default** — clinic data, fonts, audio and backups stay on the clinic network.
5. **Reversible by design** — destructive history actions require explicit confirmation and remain audited.

## Accessibility & Inclusion

- WCAG 2.1 AA contrast and focus visibility; 48px minimum touch targets on visitor-facing screens and tablet controls; keyboard-operable staff/admin; reduced-motion support; labelled native controls; no audio-only status (visual display always shows the call).
