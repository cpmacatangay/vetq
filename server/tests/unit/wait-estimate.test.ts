import { describe, expect, it } from 'vitest';
import { averageServiceMinutes, estimateWaitRange } from '../../src/domain/wait-estimate.ts';

describe('wait estimate', () => {
  it('uses a 15 minute default average until there are 3 completed samples', () => {
    expect(averageServiceMinutes([])).toBe(15);
    expect(averageServiceMinutes([10, 20])).toBe(15);
    expect(averageServiceMinutes([10, 20, 30])).toBe(20);
  });

  it('returns a zero wait for the next ticket', () => {
    expect(estimateWaitRange(1, 1, [])).toEqual({ minMinutes: 0, maxMinutes: 0 });
    expect(estimateWaitRange(1, 3, [5, 6, 7])).toEqual({ minMinutes: 0, maxMinutes: 0 });
  });

  it('applies the documented formula with 5-minute rounding', () => {
    // position 2, 1 room, default 15 min: wait 15 -> floor(11.25/5)*5=10, ceil(18.75/5)*5=20
    expect(estimateWaitRange(2, 1, [])).toEqual({ minMinutes: 10, maxMinutes: 20 });
    // position 2, 2 rooms, avg 10: ahead = ceil(1/2)=1, wait 10 -> [5, 15]
    expect(estimateWaitRange(2, 2, [10, 10, 10])).toEqual({ minMinutes: 5, maxMinutes: 15 });
    // position 3, 2 rooms, avg 20: ahead = ceil(2/2)=1, wait 20 -> [15, 25]
    expect(estimateWaitRange(3, 2, [10, 20, 30])).toEqual({ minMinutes: 15, maxMinutes: 25 });
  });

  it('treats a zero or missing active room count as one room and never goes negative', () => {
    // position 5 -> ahead 4 -> wait 60 -> [45, 75]
    expect(estimateWaitRange(5, 0, [])).toEqual({ minMinutes: 45, maxMinutes: 75 });
    expect(estimateWaitRange(0, 1, [])).toEqual({ minMinutes: 0, maxMinutes: 0 });
  });

  it('satisfies the SC-010 width bound for all positions', () => {
    for (const rooms of [1, 2, 3]) {
      for (let position = 1; position <= 50; position += 1) {
        for (const samples of [[], [10, 20, 30], [5, 8, 12, 9]]) {
          const range = estimateWaitRange(position, rooms, samples);
          expect(range.minMinutes).toBeGreaterThanOrEqual(0);
          expect(range.maxMinutes).toBeGreaterThanOrEqual(range.minMinutes);
          expect(range.maxMinutes % 5).toBe(0);
          expect(range.minMinutes % 5).toBe(0);
          const midpoint = (range.minMinutes + range.maxMinutes) / 2;
          const width = range.maxMinutes - range.minMinutes;
          expect(width).toBeLessThanOrEqual(0.5 * midpoint + 10);
        }
      }
    }
  });
});
