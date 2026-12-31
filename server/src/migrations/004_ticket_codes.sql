ALTER TABLE visit_reasons ADD COLUMN prefix TEXT NOT NULL DEFAULT '';

UPDATE visit_reasons
SET prefix = CASE name
  WHEN 'Consultation' THEN 'C'
  WHEN 'Vaccination' THEN 'V'
  WHEN 'Grooming' THEN 'G'
  WHEN 'Check-up' THEN 'K'
  WHEN 'Other' THEN 'O'
  ELSE 'R' || id
END
WHERE prefix = '';

CREATE UNIQUE INDEX idx_visit_reasons_prefix ON visit_reasons(prefix);

ALTER TABLE tickets ADD COLUMN code TEXT NOT NULL DEFAULT '';

UPDATE tickets
SET code = COALESCE(
  (SELECT vr.prefix FROM visit_reasons vr WHERE vr.name = tickets.visit_reason),
  'T'
) || CASE WHEN number < 100 THEN printf('%02d', number) ELSE CAST(number AS TEXT) END
WHERE code = '';

CREATE UNIQUE INDEX idx_tickets_day_code ON tickets(day, code);

CREATE TABLE ticket_prefix_counter (
  day TEXT NOT NULL,
  prefix TEXT NOT NULL,
  last_number INTEGER NOT NULL,
  PRIMARY KEY (day, prefix)
);

INSERT INTO ticket_prefix_counter (day, prefix, last_number)
SELECT t.day, vr.prefix, MAX(t.number)
FROM tickets t
JOIN visit_reasons vr ON vr.name = t.visit_reason
GROUP BY t.day, vr.prefix;
