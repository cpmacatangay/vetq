# Quickstart Validation Record

**Feature**: `001-vet-clinic-queue` | **Date**: 2026-12-31
**Environment**: Windows 11, Node.js v26.13.0, npm 11.7.0, production build
(`npm run build`, server started with `node server/src/index.ts`, `CLINIC_TZ=UTC`)

Automated evidence:

- `npm test`: server **128 passed** (22 files), client **63 passed** (9 files)
- `npm run test:e2e`: **40 passed** — 20 Playwright tests run in both viewports
  (`landscape` 1920x1080 and `portrait` 1080x1920)
- Built-server smoke: first-admin CLI, kiosk ticket issue, staff call/start/complete,
  public board, daily report, `/kiosk` HTML, startup backup file — all OK
  (issued 1, completed 1, backup `data/backups/vetq-YYYY-MM-DD.db` present)

## Scenario results

| # | Scenario | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Walk-in ticketing, idempotency, Check my ticket | PASS | `e2e/kiosk.spec.ts` (both viewports), `client/tests/kiosk.test.tsx`, `server/tests/integration/kiosk.test.ts`; smoke issued ticket #1 |
| 2 | Staff calls next visitor (lifecycle, roles, concurrent call) | PASS | `e2e/staff-queue.spec.ts` (both viewports), `server/tests/integration/queue.test.ts`, `client/tests/staff-queue.test.tsx`; smoke called → completed |
| 3 | Public display and announcements | PASS | `e2e/display.spec.ts` (both viewports), `client/tests/display.test.tsx`, `server/tests/integration/public.test.ts` |
| 4 | Priority and appointment management | PASS | `e2e/staff-queue.spec.ts` appointment/urgent flow, `server/tests/integration/priority.test.ts`, `appointments.test.ts`, `client/tests/admin.test.tsx` |
| 5 | Landscape and portrait touch screens | PASS | `e2e/orientation.spec.ts` runs in both landscape and portrait projects; asserts no overflow/clipping, ≥48 px targets, state preserved across resize, 3 m font proxy |
| 6 | Multi-room routing and transfers | PASS | `e2e/staff-queue.spec.ts` transfer flow (both viewports), `server/tests/integration/transfer.test.ts`, `client/tests/transfer.test.tsx` |
| 7 | Reports and audit | PASS | `e2e/reports.spec.ts` (daily reconciliation, CSV download, audit filter, deletion), `server/tests/integration/reports.test.ts` (150-ticket integrity, 55k-ticket <2 s), `audit-admin.test.ts`, `client/tests/reports.test.tsx`, `audit.test.tsx` |
| 8 | Resilience and resync | PASS | `e2e/resilience.spec.ts` (both viewports: offline read-only → resync, server restart resync, reload session, overnight archive + number reset), `server/tests/integration/sse.test.ts`, `sweep.test.ts` |
| 9 | Backup and restore | PASS | `server/tests/integration/backup.test.ts` (startup/24 h cadence, 14-copy retention, restore recovers 100% tickets/settings per SC-013); smoke confirms startup backup file; restore runbook documented in `README.md` |

Notes:

- Both orientations were exercised via the two Playwright projects; viewport rotation mid-session
  is tested by resizing within `e2e/orientation.spec.ts`.
- The built-server smoke ran the quickstart's core API path against `client/dist` served by the
  production server; full UI flows are covered by the Playwright suites above.
