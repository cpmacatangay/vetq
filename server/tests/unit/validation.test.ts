import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/errors.ts';
import {
  normalizePhone,
  validateAppointmentCode,
  validateDateOnly,
  validateIntInRange,
  validateName,
  validatePassword,
  validateRequiredText,
  validateRole,
  validateUrgentReason,
  validateUsername,
  validateUuidV4,
} from '../../src/validation.ts';

function expectValidationError(fn: () => unknown, field: string): void {
  try {
    fn();
    expect.unreachable('expected validation error');
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    const appErr = err as AppError;
    expect(appErr.statusCode).toBe(400);
    expect(appErr.code).toBe('VALIDATION_ERROR');
    const details = appErr.details as Array<{ field: string; message: string }>;
    expect(details[0]?.field).toBe(field);
  }
}

const control = String.fromCharCode(7);

describe('validation helpers', () => {
  it('validates required text and names', () => {
    expect(validateName('  Luna  ', 'petName')).toBe('Luna');
    expect(validateRequiredText('Room 1', 'name', 40)).toBe('Room 1');
    expectValidationError(() => validateName('', 'petName'), 'petName');
    expectValidationError(() => validateName('x'.repeat(61), 'petName'), 'petName');
    expectValidationError(() => validateName(`Lu${control}na`, 'petName'), 'petName');
    expectValidationError(() => validateName(42 as unknown, 'petName'), 'petName');
    expectValidationError(() => validateRequiredText('x'.repeat(41), 'name', 40), 'name');
  });

  it('normalizes and validates usernames, passwords, roles', () => {
    expect(validateUsername('  Admin.User-1 ')).toBe('admin.user-1');
    expectValidationError(() => validateUsername('ab'), 'username');
    expectValidationError(() => validateUsername('bad name'), 'username');
    expectValidationError(() => validateUsername('x'.repeat(33)), 'username');

    expect(validatePassword('12345678')).toBe('12345678');
    expectValidationError(() => validatePassword('1234567'), 'password');
    expectValidationError(() => validatePassword('x'.repeat(129)), 'password');

    expect(validateRole('clinical')).toBe('clinical');
    expectValidationError(() => validateRole('owner'), 'role');
  });

  it('normalizes appointment codes and phone numbers', () => {
    expect(validateAppointmentCode(' ab12cd ')).toBe('AB12CD');
    expectValidationError(() => validateAppointmentCode('AB1'), 'code');
    expectValidationError(() => validateAppointmentCode('AB-12'), 'code');
    expectValidationError(() => validateAppointmentCode('A'.repeat(13)), 'code');

    expect(normalizePhone('+63 (917) 123-4567')).toBe('639171234567');
    expect(normalizePhone(undefined)).toBeNull();
    expect(normalizePhone(null)).toBeNull();
    expectValidationError(() => normalizePhone('12345'), 'phone');
    expectValidationError(() => normalizePhone('1'.repeat(16)), 'phone');
  });

  it('validates UUID v4, dates, integers, urgent reasons', () => {
    expect(validateUuidV4('3b9a7c2e-1f4a-4d6b-8c2a-9f1e2d3c4b5a')).toBe(
      '3b9a7c2e-1f4a-4d6b-8c2a-9f1e2d3c4b5a',
    );
    expectValidationError(() => validateUuidV4('not-a-uuid'), 'requestId');
    expectValidationError(
      () => validateUuidV4('3b9a7c2e-1f4a-1d6b-8c2a-9f1e2d3c4b5a'),
      'requestId',
    );

    expect(validateDateOnly('2026-12-30', 'day')).toBe('2026-12-30');
    expectValidationError(() => validateDateOnly('2026-02-30', 'day'), 'day');
    expectValidationError(() => validateDateOnly('30-12-2026', 'day'), 'day');

    expect(validateIntInRange(5, 'sortOrder', 0, 100)).toBe(5);
    expectValidationError(() => validateIntInRange(1.5, 'sortOrder', 0, 100), 'sortOrder');
    expectValidationError(() => validateIntInRange(101, 'sortOrder', 0, 100), 'sortOrder');

    expect(validateUrgentReason('Difficulty breathing')).toBe('Difficulty breathing');
    expectValidationError(() => validateUrgentReason(''), 'urgentReason');
    expectValidationError(() => validateUrgentReason('x'.repeat(201)), 'urgentReason');
  });
});
