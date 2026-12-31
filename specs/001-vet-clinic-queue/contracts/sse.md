# Realtime Stream Contract (Server-Sent Events)

**Feature**: `001-vet-clinic-queue` | **Endpoint**: `GET /api/events` | **Auth**: none
(public change notifications only — no queue data is sent on the stream)

The stream carries only a monotonically increasing `revision` number. All actual data is
fetched from the authenticated or public REST snapshots, so the stream never leaks staff
data to display/kiosk devices.

## Request

```http
GET /api/events HTTP/1.1
Accept: text/event-stream
```

## Response headers

```http
Content-Type: text/event-stream; charset=utf-8
Cache-Control: no-cache, no-transform
Connection: keep-alive
X-Accel-Buffering: no
```

## Events

### `revision` — sent immediately on connect (and after each reconnect)

```text
event: revision
data: {"revision":42}

```

The client compares this with its last applied revision; if different (or if it has no
snapshot yet), it fetches its role-appropriate snapshot (see "Client algorithm").

### `change` — sent after every committed mutation

```text
event: change
data: {"revision":43}

```

Sent after any transaction that modifies tickets, queue state, rooms, visit reasons,
appointments, settings, or board-relevant data. Multiple mutations may coalesce; clients
handle out-of-order/duplicate revisions by ignoring any `revision <= lastApplied`.

### Heartbeat

Every 15 seconds the server writes a comment line to keep intermediaries and browsers from
closing an idle connection:

```text
: ping

```

## Server behavior

- The SSE hub lives in process memory: a set of open responses, one per connected browser
  tab. On boot, clients reconnect (EventSource retries automatically) and receive the current
  revision.
- After a mutating transaction commits, the server increments `meta.revision` inside that
  transaction, then broadcasts `change` with the new value to all open streams. A recall is
  a mutation: it updates `called_at`, so a refetched board lists the ticket first and the
  display re-announces it once (FR-014, FR-023).
- On the first connect of a connection, the current `meta.revision` is fetched from SQLite
  and sent as a `revision` event.
- `retry: 2000` is sent once at the start of the stream so `EventSource` reconnects 2 seconds
  after a drop (including after a server restart, SC-009).
- Dead streams are removed when the response closes or a write fails.

## Snapshot mapping

Each screen refetches its own snapshot when the revision advances:

| Screen | Snapshot request |
| --- | --- |
| Staff console / admin | `GET /api/queue` and the current history/report query |
| Public display | `GET /api/public/board` (audio triggers on newer `calledAt`) |
| Kiosk ticket-issued screen, "Check my ticket" | `GET /api/kiosk/tickets/{number}` |

## Client algorithm

1. Open `EventSource('/api/events')`.
2. On `revision` or `change`, if `event.revision > lastAppliedRevision` (or no snapshot
   loaded yet), schedule a snapshot fetch (debounce 100 ms). Coalesce multiple events into
   one fetch.
3. Apply the snapshot only if its `revision >= lastAppliedRevision`; update
   `lastAppliedRevision` and re-render.
4. On `error` (EventSource `readyState = CONNECTING`), show a visible "Reconnecting…"
   state. Keep displaying the last snapshot read-only; disable mutating buttons until a
   fresh snapshot arrives. `EventSource` reconnects by itself.
5. On reconnect, the server's `revision` event triggers step 2, which resynchronizes after
   any outage or server restart (FR-029, SC-009).

## Disconnected behavior (FR-029)

While the stream is down (or in the reconnect gap), screens keep showing the last snapshot
read-only: mutating controls are disabled and the reconnecting state is visible. No staff
action is queued or retried on the client; the action either completed on the server before
the drop (visible after resync) or never happened. On reconnect the `revision` event forces
a fresh snapshot and controls re-enable.

## Why revision-only

- A 150-ticket/day clinic produces small snapshots (tens of KB); refetching the snapshot is
  cheaper to get right than replaying deltas and guarantees clients converge to the same
  state.
- Ordering and visibility rules live in one place per snapshot endpoint; the stream does
  not need to know about roles or private fields.
- No missed-event problem: a revision is only a hint to refetch; the snapshot is
  authoritative.

## Expected update latency

The path is: transaction commit → broadcast → browser event handler → debounced fetch
(100 ms) → response on LAN. Target under 500 ms; acceptance limit is 2 seconds (SC-003).
