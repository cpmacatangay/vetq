import type { FastifyError } from 'fastify';
import { AppError } from '../errors.ts';

export function validationAppError(message: string, details?: unknown): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message, details ?? []);
}

export function isFastifyValidationError(error: FastifyError): boolean {
  return Boolean(error.validation) || error.statusCode === 400;
}
