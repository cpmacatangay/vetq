export type StaffRole = 'receptionist' | 'clinical' | 'admin';

export interface StaffUser {
  id: number;
  username: string;
  displayName: string;
  role: StaffRole;
}

export type TicketStatus =
  | 'waiting'
  | 'called'
  | 'in_service'
  | 'completed'
  | 'skipped'
  | 'no_show'
  | 'cancelled'
  | 'on_hold';

export interface TicketSummary {
  id: number;
  day: string;
  number: string;
  type: 'walk_in' | 'appointment';
  priority: 'standard' | 'urgent';
  urgentReason: string | null;
  visitReason: string;
  petName: string;
  ownerName: string;
  status: TicketStatus;
  roomId: number | null;
  roomName: string | null;
  appointmentCode: string | null;
  recallCount: number;
  createdAt: string;
  calledAt: string | null;
  waitMinutes: number | null;
}

export interface RoomActiveTicket {
  id: number;
  number: string;
  petName: string;
  status: TicketStatus;
  ownerName?: string;
  visitReason?: string;
  type?: 'walk_in' | 'appointment';
  priority?: 'standard' | 'urgent';
  waitMinutes?: number | null;
}

export interface RoomWithActive {
  id: number;
  name: string;
  active: boolean;
  activeTickets: RoomActiveTicket[];
}

export interface QueueSnapshot {
  revision: number;
  waiting: TicketSummary[];
  onHold: TicketSummary[];
  inService: TicketSummary[];
  rooms: RoomWithActive[];
  waitingCount: number;
}

export interface TicketEvent {
  id: number;
  action: string;
  fromStatus: string | null;
  toStatus: string;
  roomName: string | null;
  actorName: string | null;
  note: string | null;
  createdAt: string;
}

export interface TicketDetailResponse {
  ticket: TicketSummary;
  events: TicketEvent[];
}

export interface OccupiedRoomDetails {
  room: { id: number; name: string };
  activeTickets: RoomActiveTicket[];
}
