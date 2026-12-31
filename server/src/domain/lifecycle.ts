import { AppError } from '../errors.ts';
import type { TicketStatus } from '../services/tickets.ts';
import type { Role } from '../validation.ts';

export type LifecycleAction =
  | 'call'
  | 'recall'
  | 'start'
  | 'complete'
  | 'skip'
  | 'no_show'
  | 'hold'
  | 'return'
  | 'cancel';

interface Rule {
  from: readonly TicketStatus[];
  to: TicketStatus;
  roles: readonly Role[];
  event: string;
}

const ALL_STAFF: readonly Role[] = ['receptionist', 'clinical', 'admin'];

const RULES: Record<LifecycleAction, Rule> = {
  call: { from: ['waiting'], to: 'called', roles: ALL_STAFF, event: 'called' },
  recall: { from: ['called'], to: 'called', roles: ALL_STAFF, event: 'recalled' },
  start: { from: ['called'], to: 'in_service', roles: ALL_STAFF, event: 'started' },
  complete: {
    from: ['in_service'],
    to: 'completed',
    roles: ['clinical', 'admin'],
    event: 'completed',
  },
  skip: { from: ['called'], to: 'skipped', roles: ALL_STAFF, event: 'skipped' },
  no_show: { from: ['called'], to: 'no_show', roles: ALL_STAFF, event: 'no_show' },
  hold: { from: ['called'], to: 'on_hold', roles: ALL_STAFF, event: 'held' },
  return: {
    from: ['skipped', 'no_show', 'on_hold'],
    to: 'waiting',
    roles: ALL_STAFF,
    event: 'returned',
  },
  cancel: {
    from: ['waiting', 'called', 'on_hold'],
    to: 'cancelled',
    roles: ['receptionist', 'admin'],
    event: 'cancelled',
  },
};

export function isRoleAllowed(action: LifecycleAction, role: Role): boolean {
  return RULES[action].roles.includes(role);
}

export function canPerform(action: LifecycleAction, from: TicketStatus, role: Role): boolean {
  return RULES[action].roles.includes(role) && RULES[action].from.includes(from);
}

export function getTargetStatus(
  action: LifecycleAction,
  from: TicketStatus,
  role: Role,
): TicketStatus {
  const rule = RULES[action];
  if (!rule.roles.includes(role)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission for this action');
  }
  if (!rule.from.includes(from)) {
    throw new AppError(409, 'INVALID_TRANSITION', `Cannot ${action} a ticket that is ${from}`);
  }
  return rule.to;
}

export function eventActionFor(action: LifecycleAction): string {
  return RULES[action].event;
}
