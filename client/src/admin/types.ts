export interface AdminRoom {
  id: number;
  name: string;
  type: string | null;
  active: boolean;
  sortOrder: number;
}

export interface AdminVisitReason {
  id: number;
  name: string;
  prefix: string;
  active: boolean;
  sortOrder: number;
}

export interface AdminUser {
  id: number;
  username: string;
  displayName: string;
  role: 'receptionist' | 'clinical' | 'admin';
  active: boolean;
  createdAt: string;
}

export interface AdminSettings {
  clinic_timezone: string;
  operating_hours_open: string;
  operating_hours_close: string;
  appointments_before_walkins: string;
  announcements_enabled: string;
}

export interface AdminAppointment {
  id: number;
  code: string;
  scheduledAt: string;
  phone: string | null;
  petName: string;
  ownerName: string;
  visitReason: string;
  status: 'booked' | 'checked_in' | 'no_show' | 'cancelled';
  ticketId: number | null;
}
