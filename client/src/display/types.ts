export interface CalledTicket {
  number: string;
  petName: string;
  roomName: string;
  calledAt: string;
}

export interface NextTicket {
  number: string;
  petName: string;
}

export interface PublicBoard {
  revision: number;
  announcementsEnabled: boolean;
  called: CalledTicket[];
  next: NextTicket[];
  updatedAt: string;
}
