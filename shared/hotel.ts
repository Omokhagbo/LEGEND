export const HOUSEKEEPING_STATUSES = ['Dirty', 'Clean', 'Inspected', 'Pickup'] as const;
export type HousekeepingStatus = (typeof HOUSEKEEPING_STATUSES)[number];

export const FRONT_OFFICE_STATUSES = ['Occupied', 'Vacant'] as const;
export type FrontOfficeStatus = (typeof FRONT_OFFICE_STATUSES)[number];

export const FLOORS = ['Ground', 'Second', 'Third', 'Fourth', 'Fifth'] as const;
export type FloorName = (typeof FLOORS)[number];

export const STAFF_DEPARTMENTS = ['housekeeping', 'front_office'] as const;
export type StaffDepartment = (typeof STAFF_DEPARTMENTS)[number];

export type AccountDepartment = 'owner' | StaffDepartment;
export type RoomField = 'housekeeping' | 'frontOffice';

export interface RoomDefinition {
  roomId: string;
  floor: FloorName;
  floorOrder: number;
  roomNumber: number;
}

export const ROOM_DEFINITIONS: readonly RoomDefinition[] = [
  // Ground floor (7 rooms)
  { roomId: 'P037', floor: 'Ground', floorOrder: 0, roomNumber: 37 },
  { roomId: 'P039', floor: 'Ground', floorOrder: 0, roomNumber: 39 },
  { roomId: 'P040', floor: 'Ground', floorOrder: 0, roomNumber: 40 },
  { roomId: 'P041', floor: 'Ground', floorOrder: 0, roomNumber: 41 },
  { roomId: 'P042', floor: 'Ground', floorOrder: 0, roomNumber: 42 },
  { roomId: 'P043', floor: 'Ground', floorOrder: 0, roomNumber: 43 },
  { roomId: 'P045', floor: 'Ground', floorOrder: 0, roomNumber: 45 },
  // Second floor (7 rooms)
  { roomId: 'P237', floor: 'Second', floorOrder: 2, roomNumber: 237 },
  { roomId: 'P239', floor: 'Second', floorOrder: 2, roomNumber: 239 },
  { roomId: 'P240', floor: 'Second', floorOrder: 2, roomNumber: 240 },
  { roomId: 'P241', floor: 'Second', floorOrder: 2, roomNumber: 241 },
  { roomId: 'P242', floor: 'Second', floorOrder: 2, roomNumber: 242 },
  { roomId: 'P243', floor: 'Second', floorOrder: 2, roomNumber: 243 },
  { roomId: 'P245', floor: 'Second', floorOrder: 2, roomNumber: 245 },
  // Third floor (7 rooms)
  { roomId: 'P337', floor: 'Third', floorOrder: 3, roomNumber: 337 },
  { roomId: 'P339', floor: 'Third', floorOrder: 3, roomNumber: 339 },
  { roomId: 'P340', floor: 'Third', floorOrder: 3, roomNumber: 340 },
  { roomId: 'P341', floor: 'Third', floorOrder: 3, roomNumber: 341 },
  { roomId: 'P342', floor: 'Third', floorOrder: 3, roomNumber: 342 },
  { roomId: 'P343', floor: 'Third', floorOrder: 3, roomNumber: 343 },
  { roomId: 'P345', floor: 'Third', floorOrder: 3, roomNumber: 345 },
  // Fourth floor (7 rooms)
  { roomId: 'P437', floor: 'Fourth', floorOrder: 4, roomNumber: 437 },
  { roomId: 'P439', floor: 'Fourth', floorOrder: 4, roomNumber: 439 },
  { roomId: 'P440', floor: 'Fourth', floorOrder: 4, roomNumber: 440 },
  { roomId: 'P441', floor: 'Fourth', floorOrder: 4, roomNumber: 441 },
  { roomId: 'P442', floor: 'Fourth', floorOrder: 4, roomNumber: 442 },
  { roomId: 'P443', floor: 'Fourth', floorOrder: 4, roomNumber: 443 },
  { roomId: 'P445', floor: 'Fourth', floorOrder: 4, roomNumber: 445 },
  // Fifth floor (3 rooms)
  { roomId: 'P537', floor: 'Fifth', floorOrder: 5, roomNumber: 537 },
  { roomId: 'P539', floor: 'Fifth', floorOrder: 5, roomNumber: 539 },
  { roomId: 'P541', floor: 'Fifth', floorOrder: 5, roomNumber: 541 },
] as const;

export const VALID_ROOM_IDS = new Set<string>(ROOM_DEFINITIONS.map((r) => r.roomId));

export interface RoomRecord {
  roomId: string;
  floor: FloorName;
  floorOrder: number;
  roomNumber: number;
  housekeeping: HousekeepingStatus | null;
  frontOffice: FrontOfficeStatus | null;
  housekeepingVersion: number;
  frontOfficeVersion: number;
  updatedAt: string | null;
  updatedByUid: string | null;
  updatedByName: string | null;
}

export interface RoomHistoryEntry {
  entryId: string;
  roomId: string;
  field: RoomField;
  oldValue: string | null;
  newValue: string;
  actorUid: string;
  actorName: string;
  actorDepartment: 'Admin' | 'Owner' | 'Housekeeping' | 'Front Office';
  mutationId: string;
  createdAt: string;
}

export interface StaffMemberRecord {
  uid: string;
  fullName: string;
  email: string;
  department: AccountDepartment;
  active: boolean;
  mustChangePassword?: boolean;
  createdAt: string;
  updatedAt: string;
  createdByUid: string;
}

export type AdminAuditAction =
  | 'owner_setup'
  | 'staff_created'
  | 'staff_updated'
  | 'staff_disabled'
  | 'staff_reactivated'
  | 'password_reset_link_created';

export interface AdminAuditLogEntry {
  logId: string;
  action: AdminAuditAction;
  targetUid: string;
  targetEmail: string;
  targetName: string;
  actorUid: string;
  actorName: string;
  details: string;
  createdAt: string;
}

export interface RoomFilterState {
  search: string;
  floors: FloorName[];
  housekeeping: HousekeepingStatus[];
  frontOffice: FrontOfficeStatus[];
}

export interface RoomTotals {
  total: number;
  occupied: number;
  vacant: number;
  vacantAndInspected: number;
  vacantDirty: number;
  vacantClean: number;
}

export function createInitialRoomRecord(def: RoomDefinition): RoomRecord {
  return {
    roomId: def.roomId,
    floor: def.floor,
    floorOrder: def.floorOrder,
    roomNumber: def.roomNumber,
    housekeeping: null,
    frontOffice: null,
    housekeepingVersion: 0,
    frontOfficeVersion: 0,
    updatedAt: null,
    updatedByUid: null,
    updatedByName: null,
  };
}

export function sortRooms(rooms: readonly RoomRecord[]): RoomRecord[] {
  return [...rooms].sort((a, b) => {
    if (a.floorOrder !== b.floorOrder) {
      return a.floorOrder - b.floorOrder;
    }
    return a.roomNumber - b.roomNumber;
  });
}

export function computeRoomTotals(rooms: readonly RoomRecord[]): RoomTotals {
  let occupied = 0;
  let vacant = 0;
  let vacantAndInspected = 0;
  let vacantDirty = 0;
  let vacantClean = 0;

  for (const room of rooms) {
    if (room.frontOffice === 'Occupied') {
      occupied += 1;
    } else if (room.frontOffice === 'Vacant') {
      vacant += 1;
      if (room.housekeeping === 'Inspected') {
        vacantAndInspected += 1;
      } else if (room.housekeeping === 'Dirty') {
        vacantDirty += 1;
      } else if (room.housekeeping === 'Clean') {
        vacantClean += 1;
      }
    }
  }

  return {
    total: rooms.length,
    occupied,
    vacant,
    vacantAndInspected,
    vacantDirty,
    vacantClean,
  };
}

export function filterRooms(rooms: readonly RoomRecord[], filters: RoomFilterState): RoomRecord[] {
  const query = filters.search.trim().toLowerCase();

  return rooms.filter((room) => {
    if (query) {
      const matchesId = room.roomId.toLowerCase().includes(query);
      const matchesFloor = room.floor.toLowerCase().includes(query);
      if (!matchesId && !matchesFloor) {
        return false;
      }
    }

    if (filters.floors.length > 0 && !filters.floors.includes(room.floor)) {
      return false;
    }

    if (filters.housekeeping.length > 0) {
      if (room.housekeeping === null || !filters.housekeeping.includes(room.housekeeping)) {
        return false;
      }
    }

    if (filters.frontOffice.length > 0) {
      if (room.frontOffice === null || !filters.frontOffice.includes(room.frontOffice)) {
        return false;
      }
    }

    return true;
  });
}

export function canEditField(department: AccountDepartment | null | undefined, field: RoomField): boolean {
  if (department === 'owner') return true;
  if (department === 'housekeeping') return field === 'housekeeping';
  if (department === 'front_office') return field === 'frontOffice';
  return false;
}

export function formatDepartmentLabel(department: AccountDepartment): 'Admin' | 'Housekeeping' | 'Front Office' {
  if (department === 'owner') return 'Admin';
  if (department === 'housekeeping') return 'Housekeeping';
  return 'Front Office';
}

export function isValidStatusForField(field: RoomField, value: unknown): value is HousekeepingStatus | FrontOfficeStatus {
  if (typeof value !== 'string') return false;
  if (field === 'housekeeping') {
    return (HOUSEKEEPING_STATUSES as readonly string[]).includes(value);
  }
  return (FRONT_OFFICE_STATUSES as readonly string[]).includes(value);
}

export type TimestampLike =
  | string
  | number
  | Date
  | { toDate: () => Date }
  | { seconds: number; nanoseconds?: number }
  | null
  | undefined;

function toDateValue(input: TimestampLike): Date | null {
  if (!input) return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === 'object') {
    if ('toDate' in input && typeof input.toDate === 'function') {
      const d = input.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if ('seconds' in input && typeof input.seconds === 'number') {
      const d = new Date(input.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    return null;
  }
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatLagosDateTime(input: TimestampLike): string {
  const date = toDateValue(input);
  if (!date) return '—';

  const formatter = new Intl.DateTimeFormat('en-NG', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  return `${formatter.format(date)} WAT`;
}

export function getLagosDateKey(input: TimestampLike): string {
  const date = toDateValue(input);
  if (!date) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}
