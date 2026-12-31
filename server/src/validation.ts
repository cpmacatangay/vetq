import { AppError } from './errors.ts';

export const ROLES = ['receptionist', 'clinical', 'admin'] as const;
export type Role = (typeof ROLES)[number];

function fail(field: string, message: string): never {
  throw new AppError(400, 'VALIDATION_ERROR', 'Invalid input', [{ field, message }]);
}

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

export function validateRequiredText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string') fail(field, `required, 1-${maxLength} characters`);
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > maxLength) {
    fail(field, `required, 1-${maxLength} characters`);
  }
  if (CONTROL_CHARS.test(trimmed)) fail(field, 'must not contain control characters');
  return trimmed;
}

export function validateName(value: unknown, field: string): string {
  return validateRequiredText(value, field, 60);
}

export function validateLabel(value: unknown, field: string): string {
  return validateRequiredText(value, field, 40);
}

export function validatePrefix(value: unknown): string {
  if (typeof value !== 'string') fail('prefix', '1-3 characters: A-Z then A-Z or 0-9');
  const prefix = value.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]{0,2}$/.test(prefix)) {
    fail('prefix', '1-3 characters: A-Z then A-Z or 0-9');
  }
  return prefix;
}

export function validateUsername(value: unknown): string {
  if (typeof value !== 'string') fail('username', 'required');
  const normalized = value.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(normalized)) {
    fail('username', '3-32 characters: lowercase letters, digits, dot, underscore, hyphen');
  }
  return normalized;
}

export function validatePassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) {
    fail('password', '8-128 characters');
  }
  return value;
}

export function validateRole(value: unknown): Role {
  if (typeof value !== 'string' || !(ROLES as readonly string[]).includes(value)) {
    fail('role', `one of: ${ROLES.join(', ')}`);
  }
  return value as Role;
}

export function validateAppointmentCode(value: unknown): string {
  if (typeof value !== 'string') fail('code', '4-12 characters: A-Z and 0-9');
  const code = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) fail('code', '4-12 characters: A-Z and 0-9');
  return code;
}

export function normalizePhone(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') fail('phone', 'digits only, 7-15 digits');
  const digits = value.replace(/[\s\-().+]/g, '');
  if (!/^\d{7,15}$/.test(digits)) fail('phone', 'digits only, 7-15 digits');
  return digits;
}

export function validateUuidV4(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ) {
    fail('requestId', 'must be a UUID v4');
  }
  return value;
}

export function validateIsoDateTime(value: unknown, field: string): string {
  if (typeof value !== 'string') fail(field, 'must be an ISO-8601 date-time');
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) fail(field, 'must be an ISO-8601 date-time');
  return parsed.toISOString();
}

export function validateDateOnly(value: unknown, field: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    fail(field, 'must be a date in YYYY-MM-DD format');
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    fail(field, 'must be a valid calendar date');
  }
  return value;
}

export function validateIntInRange(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    fail(field, `must be an integer between ${min} and ${max}`);
  }
  return value;
}

export function validateUrgentReason(value: unknown): string {
  return validateRequiredText(value, 'urgentReason', 200);
}
