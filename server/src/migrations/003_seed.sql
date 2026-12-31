INSERT OR IGNORE INTO rooms (name, type, active, sort_order, created_at)
VALUES ('Room 1', NULL, 1, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

INSERT OR IGNORE INTO visit_reasons (name, active, sort_order, created_at)
VALUES
  ('Consultation', 1, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('Vaccination', 1, 2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('Grooming', 1, 3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('Check-up', 1, 4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('Other', 1, 5, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

INSERT OR IGNORE INTO clinic_settings (key, value)
VALUES
  ('operating_hours_open', '08:00'),
  ('operating_hours_close', '18:00'),
  ('appointments_before_walkins', 'true'),
  ('announcements_enabled', 'true');

INSERT OR IGNORE INTO meta (key, value) VALUES ('revision', '0');
