import { describe, expect, it } from 'vitest';
import {
  canPerform,
  eventActionFor,
  getTargetStatus,
  isRoleAllowed,
  type LifecycleAction,
} from '../../src/domain/lifecycle.ts';
import { AppError } from '../../src/errors.ts';
import type { TicketStatus } from '../../src/services/tickets.ts';
import type { Role } from '../../src/validation.ts';

const ALL_STAFF: Role[] = ['receptionist', 'clinical', 'admin'];

function expectError(fn: () => unknown, statusCode: number, code: string): void {
  try {
    fn();
    expect.unreachable('expected error');
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).statusCode).toBe(statusCode);
    expect((err as AppError).code).toBe(code);
  }
}

describe('lifecycle transitions', () => {
  const allowed: Array<[LifecycleAction, TicketStatus, TicketStatus]> = [
    ['call', 'waiting', 'called'],
    ['recall', 'called', 'called'],
    ['start', 'called', 'in_service'],
    ['complete', 'in_service', 'completed'],
    ['skip', 'called', 'skipped'],
    ['no_show', 'called', 'no_show'],
    ['hold', 'called', 'on_hold'],
    ['return', 'skipped', 'waiting'],
    ['return', 'no_show', 'waiting'],
    ['return', 'on_hold', 'waiting'],
    ['cancel', 'waiting', 'cancelled'],
    ['cancel', 'called', 'cancelled'],
    ['cancel', 'on_hold', 'cancelled'],
  ];

  it.each(allowed)('allows %s from %s to %s', (action, from, to) => {
    for (const role of ALL_STAFF) {
      if (action === 'complete' && role === 'receptionist') continue;
      if (action === 'cancel' && role === 'clinical') continue;
      expect(canPerform(action, from, role)).toBe(true);
      expect(getTargetStatus(action, from, role)).toBe(to);
    }
  });

  it('allows all staff to start service but restricts complete to clinical and admin', () => {
    expect(canPerform('start', 'called', 'receptionist')).toBe(true);
    expect(canPerform('complete', 'in_service', 'receptionist')).toBe(false);
    expect(isRoleAllowed('start', 'receptionist')).toBe(true);
    expect(isRoleAllowed('start', 'clinical')).toBe(true);
    expect(isRoleAllowed('start', 'admin')).toBe(true);
    expectError(
      () => getTargetStatus('complete', 'in_service', 'receptionist'),
      403,
      'FORBIDDEN',
    );
  });

  it('restricts cancel to receptionist and admin', () => {
    expect(canPerform('cancel', 'waiting', 'clinical')).toBe(false);
    expectError(() => getTargetStatus('cancel', 'waiting', 'clinical'), 403, 'FORBIDDEN');
    expect(isRoleAllowed('cancel', 'receptionist')).toBe(true);
    expect(isRoleAllowed('cancel', 'admin')).toBe(true);
  });

  it('rejects invalid transitions with INVALID_TRANSITION', () => {
    const invalid: Array<[LifecycleAction, TicketStatus]> = [
      ['start', 'waiting'],
      ['complete', 'called'],
      ['recall', 'waiting'],
      ['skip', 'in_service'],
      ['no_show', 'waiting'],
      ['hold', 'in_service'],
      ['return', 'called'],
      ['return', 'waiting'],
      ['cancel', 'in_service'],
      ['cancel', 'completed'],
      ['cancel', 'skipped'],
      ['call', 'called'],
    ];
    for (const [action, from] of invalid) {
      expect(canPerform(action, from, 'admin')).toBe(false);
      expectError(() => getTargetStatus(action, from, 'admin'), 409, 'INVALID_TRANSITION');
    }
  });

  it('maps actions to ticket event names', () => {
    expect(eventActionFor('call')).toBe('called');
    expect(eventActionFor('recall')).toBe('recalled');
    expect(eventActionFor('start')).toBe('started');
    expect(eventActionFor('complete')).toBe('completed');
    expect(eventActionFor('skip')).toBe('skipped');
    expect(eventActionFor('no_show')).toBe('no_show');
    expect(eventActionFor('hold')).toBe('held');
    expect(eventActionFor('return')).toBe('returned');
    expect(eventActionFor('cancel')).toBe('cancelled');
  });
});
