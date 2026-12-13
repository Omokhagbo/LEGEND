import {
  canEditField,
  createInitialRoomRecord,
  formatDepartmentLabel,
  isValidStatusForField,
  ROOM_DEFINITIONS,
  sortRooms,
  VALID_ROOM_IDS,
  type AdminAuditLogEntry,
  type AccountDepartment,
  type FrontOfficeStatus,
  type HousekeepingStatus,
  type RoomField,
  type RoomHistoryEntry,
  type RoomRecord,
  type StaffDepartment,
  type StaffMemberRecord,
} from '../shared/hotel.ts';

export class HttpError extends Error {
  status: number;
  code: string;
  latestRoom?: RoomRecord;

  constructor(status: number, code: string, message: string, latestRoom?: RoomRecord) {
    super(message);
    this.status = status;
    this.code = code;
    this.latestRoom = latestRoom;
  }
}

export interface RoomUpdateInput {
  roomId: string;
  field: RoomField;
  newValue: string;
  expectedVersion: number;
  mutationId: string;
}

export interface RoomUpdateResult {
  room: RoomRecord;
  historyEntry: RoomHistoryEntry | null;
  noop: boolean;
  deduplicated: boolean;
}

export interface CreateStaffInput {
  fullName: string;
  email: string;
  department: string;
}

export interface UpdateStaffInput {
  targetUid: string;
  fullName?: string;
  department?: string;
  active?: boolean;
}

export function assertValidStaffDepartment(department: unknown): asserts department is StaffDepartment {
  if (department !== 'housekeeping' && department !== 'front_office') {
    throw new HttpError(
      400,
      'INVALID_DEPARTMENT',
      'Staff department must be Housekeeping or Front Office. Admin or owner roles cannot be assigned.'
    );
  }
}

export function assertActiveActor(
  actor: StaffMemberRecord | null,
  configuredOwnerUid: string | undefined
): asserts actor is StaffMemberRecord {
  if (!actor) {
    throw new HttpError(403, 'ACCOUNT_NOT_PROVISIONED', 'Your account is not provisioned for LEGEND HOTEL | P Rooms.');
  }
  if (!actor.active) {
    throw new HttpError(403, 'ACCOUNT_DISABLED', 'Your access has been disabled by the hotel owner.');
  }
  if (actor.department === 'owner') {
    if (!configuredOwnerUid || actor.uid !== configuredOwnerUid) {
      throw new HttpError(403, 'OWNER_UID_MISMATCH', 'Owner authority is restricted to the configured server OWNER_UID.');
    }
  }
}

export function assertOwnerActor(
  actor: StaffMemberRecord | null,
  configuredOwnerUid: string | undefined
): asserts actor is StaffMemberRecord {
  assertActiveActor(actor, configuredOwnerUid);
  if (actor.department !== 'owner') {
    throw new HttpError(403, 'OWNER_ONLY', 'Only the hotel owner may perform this action.');
  }
  if (!configuredOwnerUid || actor.uid !== configuredOwnerUid) {
    throw new HttpError(403, 'OWNER_UID_MISMATCH', 'Owner authority is restricted to the configured server OWNER_UID.');
  }
}

export function validateRoomUpdateInput(input: RoomUpdateInput): void {
  if (!VALID_ROOM_IDS.has(input.roomId)) {
    throw new HttpError(404, 'ROOM_NOT_FOUND', `Room ${input.roomId} does not exist.`);
  }
  if (input.field !== 'housekeeping' && input.field !== 'frontOffice') {
    throw new HttpError(400, 'INVALID_FIELD', 'Field must be housekeeping or frontOffice.');
  }
  if (!isValidStatusForField(input.field, input.newValue)) {
    throw new HttpError(400, 'INVALID_STATUS', `Invalid ${input.field} status value.`);
  }
  if (typeof input.expectedVersion !== 'number' || !Number.isInteger(input.expectedVersion) || input.expectedVersion < 0) {
    throw new HttpError(400, 'INVALID_VERSION', 'Expected field version must be a non-negative integer.');
  }
  if (
    typeof input.mutationId !== 'string' ||
    input.mutationId.length < 8 ||
    input.mutationId.length > 128 ||
    !/^[a-zA-Z0-9_-]+$/.test(input.mutationId)
  ) {
    throw new HttpError(400, 'INVALID_MUTATION_ID', 'Invalid mutation identifier.');
  }
}

export function applyTransactionalRoomUpdate(params: {
  actor: StaffMemberRecord;
  configuredOwnerUid: string | undefined;
  room: RoomRecord | null;
  existingMutationExists: boolean;
  input: RoomUpdateInput;
  nowIso: string;
  entryId: string;
}): RoomUpdateResult {
  const { actor, configuredOwnerUid, room, existingMutationExists, input, nowIso, entryId } = params;

  assertActiveActor(actor, configuredOwnerUid);
  validateRoomUpdateInput(input);

  if (!canEditField(actor.department, input.field)) {
    throw new HttpError(
      403,
      'ROLE_FORBIDDEN',
      `${formatDepartmentLabel(actor.department)} accounts cannot modify ${input.field === 'housekeeping' ? 'Housekeeping' : 'Front Office'}.`
    );
  }

  if (!room) {
    throw new HttpError(404, 'ROOM_NOT_FOUND', `Room ${input.roomId} has not been seeded yet.`);
  }

  if (existingMutationExists) {
    return {
      room,
      historyEntry: null,
      noop: false,
      deduplicated: true,
    };
  }

  const currentFieldValue = input.field === 'housekeeping' ? room.housekeeping : room.frontOffice;
  const currentFieldVersion = input.field === 'housekeeping' ? room.housekeepingVersion : room.frontOfficeVersion;

  if (currentFieldValue === input.newValue) {
    return {
      room,
      historyEntry: null,
      noop: true,
      deduplicated: false,
    };
  }

  if (currentFieldVersion !== input.expectedVersion) {
    throw new HttpError(
      409,
      'VERSION_CONFLICT',
      `${input.field === 'housekeeping' ? 'Housekeeping' : 'Front Office'} status for ${room.roomId} was updated by ${room.updatedByName ?? 'another staff member'}. Review the latest status before saving.`,
      room
    );
  }

  const updatedRoom: RoomRecord = {
    ...room,
    housekeeping: input.field === 'housekeeping' ? (input.newValue as HousekeepingStatus) : room.housekeeping,
    frontOffice: input.field === 'frontOffice' ? (input.newValue as FrontOfficeStatus) : room.frontOffice,
    housekeepingVersion: input.field === 'housekeeping' ? room.housekeepingVersion + 1 : room.housekeepingVersion,
    frontOfficeVersion: input.field === 'frontOffice' ? room.frontOfficeVersion + 1 : room.frontOfficeVersion,
    updatedAt: nowIso,
    updatedByUid: actor.uid,
    updatedByName: actor.fullName,
  };

  const historyEntry: RoomHistoryEntry = {
    entryId,
    roomId: room.roomId,
    field: input.field,
    oldValue: currentFieldValue,
    newValue: input.newValue,
    actorUid: actor.uid,
    actorName: actor.fullName,
    actorDepartment: formatDepartmentLabel(actor.department),
    mutationId: input.mutationId,
    createdAt: nowIso,
  };

  return {
    room: updatedRoom,
    historyEntry,
    noop: false,
    deduplicated: false,
  };
}

// In-memory store implementing identical transactional semantics for unit tests
export class InMemoryHotelStore {
  rooms = new Map<string, RoomRecord>();
  history: RoomHistoryEntry[] = [];
  staff = new Map<string, StaffMemberRecord>();
  authDisabled = new Set<string>();
  revokedTokensAfter = new Map<string, number>();
  auditLog: AdminAuditLogEntry[] = [];
  mutations = new Set<string>();
  publicSignupEnabled = false;
  configuredOwnerUid: string;
  private seq = 0;

  constructor(configuredOwnerUid: string) {
    this.configuredOwnerUid = configuredOwnerUid;
  }

  seedMissingRooms(): number {
    let created = 0;
    for (const def of ROOM_DEFINITIONS) {
      if (!this.rooms.has(def.roomId)) {
        this.rooms.set(def.roomId, createInitialRoomRecord(def));
        created += 1;
      }
    }
    return created;
  }

  setupOwner(params: { uid: string; email: string; fullName: string; nowIso: string }): StaffMemberRecord {
    if (params.uid !== this.configuredOwnerUid) {
      throw new HttpError(403, 'OWNER_UID_MISMATCH', 'Setup UID does not match configured OWNER_UID.');
    }
    const existingOwner = Array.from(this.staff.values()).find((s) => s.department === 'owner');
    if (existingOwner && existingOwner.uid !== params.uid) {
      throw new HttpError(409, 'OWNER_ALREADY_BOUND', 'A sole owner account is already configured.');
    }
    const record: StaffMemberRecord = {
      uid: params.uid,
      fullName: params.fullName,
      email: params.email.toLowerCase(),
      department: 'owner',
      active: true,
      createdAt: existingOwner?.createdAt ?? params.nowIso,
      updatedAt: params.nowIso,
      createdByUid: params.uid,
    };
    this.staff.set(params.uid, record);
    this.auditLog.unshift({
      logId: `audit_${++this.seq}`,
      action: 'owner_setup',
      targetUid: params.uid,
      targetEmail: record.email,
      targetName: record.fullName,
      actorUid: params.uid,
      actorName: record.fullName,
      details: 'Sole owner account verified and rooms seeded.',
      createdAt: params.nowIso,
    });
    return record;
  }

  publicSignupAttempt(): never {
    if (!this.publicSignupEnabled) {
      throw new HttpError(403, 'SIGNUP_DISABLED', 'Public account creation is disabled.');
    }
    throw new HttpError(403, 'SIGNUP_DISABLED', 'Public account creation is disabled.');
  }

  getRoomsForActor(actorUid: string, tokenIssuedAtMs = Date.now()): RoomRecord[] {
    const revokedAt = this.revokedTokensAfter.get(actorUid);
    if (revokedAt && tokenIssuedAtMs <= revokedAt) {
      throw new HttpError(401, 'TOKEN_REVOKED', 'Session revoked.');
    }
    if (this.authDisabled.has(actorUid)) {
      throw new HttpError(403, 'ACCOUNT_DISABLED', 'Account disabled.');
    }
    const actor = this.staff.get(actorUid) ?? null;
    assertActiveActor(actor, this.configuredOwnerUid);
    return sortRooms(Array.from(this.rooms.values()));
  }

  createStaff(actorUid: string, input: CreateStaffInput, newUid: string, nowIso: string): StaffMemberRecord {
    const actor = this.staff.get(actorUid) ?? null;
    assertOwnerActor(actor, this.configuredOwnerUid);
    assertValidStaffDepartment(input.department);

    const trimmedName = input.fullName.trim();
    const normalizedEmail = input.email.trim().toLowerCase();
    if (!trimmedName) {
      throw new HttpError(400, 'INVALID_NAME', 'Full name is required.');
    }
    if (!normalizedEmail.includes('@')) {
      throw new HttpError(400, 'INVALID_EMAIL', 'Valid work email is required.');
    }
    for (const member of this.staff.values()) {
      if (member.email === normalizedEmail) {
        throw new HttpError(409, 'EMAIL_EXISTS', 'An account with this work email already exists.');
      }
    }

    const record: StaffMemberRecord = {
      uid: newUid,
      fullName: trimmedName,
      email: normalizedEmail,
      department: input.department,
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdByUid: actor.uid,
    };
    this.staff.set(newUid, record);
    this.auditLog.unshift({
      logId: `audit_${++this.seq}`,
      action: 'staff_created',
      targetUid: record.uid,
      targetEmail: record.email,
      targetName: record.fullName,
      actorUid: actor.uid,
      actorName: actor.fullName,
      details: `Created ${formatDepartmentLabel(record.department)} staff account.`,
      createdAt: nowIso,
    });
    return record;
  }

  updateStaff(actorUid: string, input: UpdateStaffInput, nowIso: string, nowMs = Date.now()): StaffMemberRecord {
    const actor = this.staff.get(actorUid) ?? null;
    assertOwnerActor(actor, this.configuredOwnerUid);

    const target = this.staff.get(input.targetUid);
    if (!target) {
      throw new HttpError(404, 'STAFF_NOT_FOUND', 'Staff account not found.');
    }
    if (target.department === 'owner') {
      throw new HttpError(403, 'OWNER_IMMUTABLE', 'Owner account role and active status cannot be modified here.');
    }

    let nextDepartment: AccountDepartment = target.department;
    if (input.department !== undefined) {
      assertValidStaffDepartment(input.department);
      nextDepartment = input.department;
    }

    const nextActive = input.active !== undefined ? input.active : target.active;
    const nextName = input.fullName !== undefined ? input.fullName.trim() : target.fullName;
    if (!nextName) {
      throw new HttpError(400, 'INVALID_NAME', 'Full name cannot be empty.');
    }

    const updated: StaffMemberRecord = {
      ...target,
      fullName: nextName,
      department: nextDepartment,
      active: nextActive,
      updatedAt: nowIso,
    };
    this.staff.set(target.uid, updated);

    if (!nextActive && target.active) {
      this.authDisabled.add(target.uid);
      this.revokedTokensAfter.set(target.uid, nowMs);
      this.auditLog.unshift({
        logId: `audit_${++this.seq}`,
        action: 'staff_disabled',
        targetUid: updated.uid,
        targetEmail: updated.email,
        targetName: updated.fullName,
        actorUid: actor.uid,
        actorName: actor.fullName,
        details: 'Disabled staff access and revoked active sessions.',
        createdAt: nowIso,
      });
    } else if (nextActive && !target.active) {
      this.authDisabled.delete(target.uid);
      this.auditLog.unshift({
        logId: `audit_${++this.seq}`,
        action: 'staff_reactivated',
        targetUid: updated.uid,
        targetEmail: updated.email,
        targetName: updated.fullName,
        actorUid: actor.uid,
        actorName: actor.fullName,
        details: 'Reactivated staff access.',
        createdAt: nowIso,
      });
    } else {
      this.auditLog.unshift({
        logId: `audit_${++this.seq}`,
        action: 'staff_updated',
        targetUid: updated.uid,
        targetEmail: updated.email,
        targetName: updated.fullName,
        actorUid: actor.uid,
        actorName: actor.fullName,
        details: `Updated profile (${formatDepartmentLabel(updated.department)}).`,
        createdAt: nowIso,
      });
    }

    return updated;
  }

  updateRoom(actorUid: string, input: RoomUpdateInput, nowIso: string, tokenIssuedAtMs = Date.now()): RoomUpdateResult {
    const revokedAt = this.revokedTokensAfter.get(actorUid);
    if (revokedAt && tokenIssuedAtMs <= revokedAt) {
      throw new HttpError(401, 'TOKEN_REVOKED', 'Session revoked.');
    }
    if (this.authDisabled.has(actorUid)) {
      throw new HttpError(403, 'ACCOUNT_DISABLED', 'Account disabled.');
    }

    const actor = this.staff.get(actorUid) ?? null;
    const room = this.rooms.get(input.roomId) ?? null;
    const result = applyTransactionalRoomUpdate({
      actor: actor as StaffMemberRecord,
      configuredOwnerUid: this.configuredOwnerUid,
      room,
      existingMutationExists: this.mutations.has(input.mutationId),
      input,
      nowIso,
      entryId: `hist_${++this.seq}`,
    });

    if (!result.noop && !result.deduplicated && result.historyEntry) {
      this.rooms.set(result.room.roomId, result.room);
      this.history.unshift(result.historyEntry);
      this.mutations.add(input.mutationId);
    }

    return result;
  }
}
