CREATE TABLE tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  number INTEGER NOT NULL CHECK (number >= 1),
  type TEXT NOT NULL CHECK (type IN ('walk_in', 'appointment')),
  priority TEXT NOT NULL DEFAULT 'standard' CHECK (priority IN ('standard', 'urgent')),
  urgent_reason TEXT,
  visit_reason TEXT NOT NULL,
  pet_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'waiting', 'called', 'in_service', 'completed',
    'skipped', 'no_show', 'cancelled', 'on_hold'
  )),
  room_id INTEGER REFERENCES rooms(id),
  appointment_id INTEGER REFERENCES appointments(id),
  arrival_seq INTEGER NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  called_at TEXT,
  service_started_at TEXT,
  completed_at TEXT,
  recall_count INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (day, number),
  CHECK (
    (priority = 'urgent' AND urgent_reason IS NOT NULL)
    OR (priority = 'standard' AND urgent_reason IS NULL)
  )
);

CREATE TABLE appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  scheduled_at TEXT NOT NULL,
  phone TEXT,
  pet_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  visit_reason_id INTEGER NOT NULL REFERENCES visit_reasons(id),
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'checked_in', 'no_show', 'cancelled')),
  ticket_id INTEGER UNIQUE REFERENCES tickets(id),
  created_at TEXT NOT NULL
);

CREATE TABLE ticket_counter (
  day TEXT PRIMARY KEY,
  last_number INTEGER NOT NULL
);

CREATE TABLE kiosk_requests (
  request_id TEXT PRIMARY KEY,
  ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE ticket_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  room_id INTEGER REFERENCES rooms(id),
  actor_user_id INTEGER REFERENCES users(id),
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_tickets_day_status ON tickets(day, status);
CREATE INDEX idx_tickets_status ON tickets(status);
CREATE INDEX idx_tickets_room ON tickets(room_id);
CREATE INDEX idx_ticket_events_ticket ON ticket_events(ticket_id, id);
CREATE INDEX idx_audit_log_created ON audit_log(created_at);

CREATE TRIGGER audit_log_no_update
BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;

CREATE TRIGGER audit_log_no_delete
BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
