export type TicketStatus =
  | 'waiting'
  | 'called'
  | 'in_service'
  | 'completed'
  | 'skipped'
  | 'no_show'
  | 'cancelled'
  | 'on_hold';

export interface WaitRange {
  minMinutes: number;
  maxMinutes: number;
}

export interface VisitReason {
  id: number;
  name: string;
}

export interface KioskBootstrap {
  clinicName: string;
  visitReasons: VisitReason[];
}

export interface IssuedTicket {
  number: string;
  day?: string;
  petName: string;
  position?: number;
  estimatedWait?: WaitRange;
  status?: TicketStatus;
  roomName?: string | null;
}

export interface KioskStatusTicket {
  number: string;
  status: TicketStatus;
  position: number | null;
  estimatedWait: WaitRange | null;
  roomName: string | null;
}
