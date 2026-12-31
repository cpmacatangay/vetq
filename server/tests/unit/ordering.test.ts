import { describe, expect, it } from 'vitest';
import { compareQueueOrder, sortByQueueOrder } from '../../src/domain/ordering.ts';

interface T {
  id: string;
  priority: 'standard' | 'urgent';
  type: 'walk_in' | 'appointment';
  arrival_seq: number;
}

const ticket = (id: string, overrides: Partial<T> = {}): T => ({
  id,
  priority: 'standard',
  type: 'walk_in',
  arrival_seq: 0,
  ...overrides,
});

const ids = (list: T[]) => list.map((t) => t.id);

describe('queue ordering', () => {
  it('places urgent tickets ahead of all standard tickets, FIFO among urgent', () => {
    const list = [
      ticket('walk-1', { arrival_seq: 1 }),
      ticket('urgent-2', { priority: 'urgent', arrival_seq: 5 }),
      ticket('appt-1', { type: 'appointment', arrival_seq: 2 }),
      ticket('urgent-1', { priority: 'urgent', arrival_seq: 3 }),
    ];
    expect(ids(sortByQueueOrder(list, true))).toEqual(['urgent-1', 'urgent-2', 'appt-1', 'walk-1']);
  });

  it('orders standard appointments before walk-ins when the policy is enabled', () => {
    const list = [
      ticket('walk-1', { arrival_seq: 1 }),
      ticket('appt-2', { type: 'appointment', arrival_seq: 10 }),
      ticket('appt-1', { type: 'appointment', arrival_seq: 4 }),
    ];
    expect(ids(sortByQueueOrder(list, true))).toEqual(['appt-1', 'appt-2', 'walk-1']);
  });

  it('orders purely by arrival when the policy is disabled', () => {
    const list = [
      ticket('appt-1', { type: 'appointment', arrival_seq: 10 }),
      ticket('walk-1', { arrival_seq: 1 }),
    ];
    expect(ids(sortByQueueOrder(list, false))).toEqual(['walk-1', 'appt-1']);
  });

  it('keeps urgent tickets FIFO regardless of appointment type', () => {
    const list = [
      ticket('urgent-appt', { priority: 'urgent', type: 'appointment', arrival_seq: 5 }),
      ticket('urgent-walk', { priority: 'urgent', arrival_seq: 2 }),
    ];
    expect(ids(sortByQueueOrder(list, true))).toEqual(['urgent-walk', 'urgent-appt']);
  });

  it('does not mutate the input array and is deterministic', () => {
    const list = [ticket('b', { arrival_seq: 2 }), ticket('a', { arrival_seq: 1 })];
    const sorted = sortByQueueOrder(list, true);
    expect(ids(list)).toEqual(['b', 'a']);
    expect(ids(sorted)).toEqual(['a', 'b']);
    expect(compareQueueOrder(list[0]!, list[1]!, true)).toBeGreaterThan(0);
    expect(compareQueueOrder(list[1]!, list[1]!, true)).toBe(0);
  });
});
