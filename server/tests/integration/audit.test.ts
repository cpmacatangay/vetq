import { describe, expect, it, vi } from 'vitest';
import { writeAudit } from '../../src/services/audit.ts';
import { getRevision, mutateWithRevision } from '../../src/services/revision.ts';
import { RevisionHub } from '../../src/services/revision-hub.ts';
import { makeDb } from '../helpers.ts';

describe('audit log', () => {
  it('stores entries with serialized details', () => {
    const db = makeDb();
    writeAudit(db, {
      actorUserId: null,
      action: 'ticket_created',
      entityType: 'ticket',
      entityId: 7,
      details: { number: 12 },
    });
    const row = db.prepare('SELECT * FROM audit_log').get() as {
      actor_user_id: number | null;
      action: string;
      entity_type: string;
      entity_id: string;
      details: string;
      created_at: string;
    };
    expect(row.action).toBe('ticket_created');
    expect(row.entity_type).toBe('ticket');
    expect(row.entity_id).toBe('7');
    expect(JSON.parse(row.details)).toEqual({ number: 12 });
    expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    db.close();
  });

  it('is append-only via triggers', () => {
    const db = makeDb();
    writeAudit(db, { action: 'login', entityType: 'session' });
    expect(() => db.prepare("UPDATE audit_log SET action = 'x'").run()).toThrow(/append-only/);
    expect(() => db.prepare('DELETE FROM audit_log').run()).toThrow(/append-only/);
    const count = db.prepare('SELECT COUNT(*) AS n FROM audit_log').get() as { n: number };
    expect(count.n).toBe(1);
    db.close();
  });
});

describe('revision counter and mutation helper', () => {
  it('increments revision inside a transaction and broadcasts once after commit', () => {
    const db = makeDb();
    const hub = new RevisionHub();
    const seen: number[] = [];
    hub.subscribe((rev) => seen.push(rev));

    const result = mutateWithRevision(db, hub, () => {
      writeAudit(db, { action: 'a', entityType: 'test' });
      return 42;
    });

    expect(result).toBe(42);
    expect(getRevision(db)).toBe(1);
    expect(seen).toEqual([1]);

    mutateWithRevision(db, hub, () => 1);
    expect(getRevision(db)).toBe(2);
    expect(seen).toEqual([1, 2]);
    db.close();
  });

  it('rolls back and does not broadcast when the mutation throws', () => {
    const db = makeDb();
    const hub = new RevisionHub();
    const listener = vi.fn();
    hub.subscribe(listener);

    expect(() =>
      mutateWithRevision(db, hub, () => {
        writeAudit(db, { action: 'a', entityType: 'test' });
        throw new Error('nope');
      }),
    ).toThrow('nope');

    expect(getRevision(db)).toBe(0);
    expect(listener).not.toHaveBeenCalled();
    const count = db.prepare('SELECT COUNT(*) AS n FROM audit_log').get() as { n: number };
    expect(count.n).toBe(0);
    db.close();
  });
});
