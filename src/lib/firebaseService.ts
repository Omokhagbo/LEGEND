import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  canEditField,
  createInitialRoomRecord,
  formatDepartmentLabel,
  getLagosDateKey,
  ROOM_DEFINITIONS,
  type AdminAuditLogEntry,
  type FrontOfficeStatus,
  type HousekeepingStatus,
  type RoomField,
  type RoomHistoryEntry,
  type RoomRecord,
  type StaffDepartment,
  type StaffMemberRecord,
} from '../../shared/hotel.ts';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export const SOLE_OWNER_EMAIL = 'belloomokhagbo247@gmail.com';

export class RoomConflictError extends Error {
  latestRoom: RoomRecord;

  constructor(message: string, latestRoom: RoomRecord) {
    super(message);
    this.latestRoom = latestRoom;
  }
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function generateEphemeralPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') + 'A1!';
}

export type BootstrapResult =
  | { status: 'ok'; staff: StaffMemberRecord }
  | { status: 'needs_verification'; email: string }
  | { status: 'disabled' }
  | { status: 'not_provisioned'; email: string };

export async function bootstrapOrLoadStaffProfile(user: User): Promise<BootstrapResult> {
  const staffRef = doc(db, 'staff', user.uid);
  let snap;
  try {
    snap = await getDoc(staffRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `staff/${user.uid}`);
  }

  if (snap.exists()) {
    const data = snap.data() as StaffMemberRecord;
    if (!data.active) {
      return { status: 'disabled' };
    }
    if (!user.emailVerified) {
      return { status: 'needs_verification', email: user.email ?? data.email };
    }
    return { status: 'ok', staff: data };
  }

  const email = (user.email ?? '').trim().toLowerCase();
  if (!user.emailVerified) {
    return { status: 'needs_verification', email };
  }

  if (email === SOLE_OWNER_EMAIL) {
    const ownerName = user.displayName?.trim() || 'Admin';
    const batch = writeBatch(db);

    const ownerRecord = {
      uid: user.uid,
      fullName: ownerName,
      email,
      department: 'owner' as const,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdByUid: user.uid,
    };

    batch.set(staffRef, ownerRecord);

    const logId = generateId();
    batch.set(doc(db, 'adminAuditLog', logId), {
      logId,
      action: 'owner_setup',
      targetUid: user.uid,
      targetEmail: email,
      targetName: ownerName,
      actorUid: user.uid,
      actorName: ownerName,
      details: 'Admin account verified and 31 P Rooms seeded.',
      createdAt: serverTimestamp(),
    });

    // Seed any missing rooms among the 31 P Rooms without resetting existing data
    let existingRoomIds = new Set<string>();
    try {
      const existingRoomsSnap = await getDocs(query(collection(db, 'rooms'), limit(50)));
      existingRoomIds = new Set(existingRoomsSnap.docs.map((d) => d.id));
    } catch {
      existingRoomIds = new Set<string>();
    }

    for (const def of ROOM_DEFINITIONS) {
      if (!existingRoomIds.has(def.roomId)) {
        batch.set(doc(db, 'rooms', def.roomId), createInitialRoomRecord(def));
      }
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `staff/${user.uid}`);
    }

    const createdSnap = await getDoc(staffRef);
    return { status: 'ok', staff: createdSnap.data() as StaffMemberRecord };
  }

  return { status: 'not_provisioned', email };
}

export async function triggerVerificationEmail(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function seedMissingRoomsClient(): Promise<{ seeded: number; total: number }> {
  const existingSnap = await getDocs(query(collection(db, 'rooms'), limit(50)));
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));
  const missing = ROOM_DEFINITIONS.filter((def) => !existingIds.has(def.roomId));

  if (missing.length === 0) {
    return { seeded: 0, total: existingIds.size };
  }

  const batch = writeBatch(db);
  for (const def of missing) {
    batch.set(doc(db, 'rooms', def.roomId), createInitialRoomRecord(def));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'rooms');
  }

  return { seeded: missing.length, total: existingIds.size + missing.length };
}

export async function updateRoomStatusTx(params: {
  roomId: string;
  field: RoomField;
  newValue: string;
  expectedVersion: number;
  mutationId: string;
  actor: StaffMemberRecord;
}): Promise<{ room: RoomRecord; noop: boolean }> {
  const { roomId, field, newValue, expectedVersion, mutationId, actor } = params;

  if (!canEditField(actor.department, field)) {
    throw new Error(
      `${formatDepartmentLabel(actor.department)} accounts cannot modify ${field === 'housekeeping' ? 'Housekeeping' : 'Front Office'}.`
    );
  }

  const roomRef = doc(db, 'rooms', roomId);
  const entryId = generateId();
  const roomHistoryRef = doc(db, 'rooms', roomId, 'history', entryId);
  const globalHistoryRef = doc(db, 'roomHistory', entryId);

  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) {
        throw new Error(`Room ${roomId} has not been seeded yet.`);
      }

      const currentRoom = snap.data() as RoomRecord;
      const currentVal = field === 'housekeeping' ? currentRoom.housekeeping : currentRoom.frontOffice;
      const currentVer =
        field === 'housekeeping' ? currentRoom.housekeepingVersion : currentRoom.frontOfficeVersion;

      if (currentVal === newValue) {
        return { room: currentRoom, noop: true };
      }

      if (currentVer !== expectedVersion) {
        throw new RoomConflictError(
          `${field === 'housekeeping' ? 'Housekeeping' : 'Front Office'} status for ${roomId} was updated by ${currentRoom.updatedByName ?? 'another staff member'}. Review the latest status before saving.`,
          currentRoom
        );
      }

      const nextVersion = currentVer + 1;
      const roomPatch =
        field === 'housekeeping'
          ? {
              housekeeping: newValue as HousekeepingStatus,
              housekeepingVersion: nextVersion,
              updatedAt: serverTimestamp(),
              updatedByUid: actor.uid,
              updatedByName: actor.fullName,
            }
          : {
              frontOffice: newValue as FrontOfficeStatus,
              frontOfficeVersion: nextVersion,
              updatedAt: serverTimestamp(),
              updatedByUid: actor.uid,
              updatedByName: actor.fullName,
            };

      tx.update(roomRef, roomPatch);

      const historyPayload = {
        entryId,
        roomId,
        field,
        oldValue: currentVal ?? null,
        newValue,
        actorUid: actor.uid,
        actorName: actor.fullName,
        actorDepartment: formatDepartmentLabel(actor.department),
        mutationId,
        createdAt: serverTimestamp(),
      };

      tx.set(roomHistoryRef, historyPayload);
      tx.set(globalHistoryRef, historyPayload);

      const optimisticRoom: RoomRecord = {
        ...currentRoom,
        ...(field === 'housekeeping'
          ? {
              housekeeping: newValue as HousekeepingStatus,
              housekeepingVersion: nextVersion,
            }
          : {
              frontOffice: newValue as FrontOfficeStatus,
              frontOfficeVersion: nextVersion,
            }),
        updatedByUid: actor.uid,
        updatedByName: actor.fullName,
      };

      return { room: optimisticRoom, noop: false };
    });

    return result;
  } catch (error) {
    if (error instanceof RoomConflictError) {
      throw error;
    }
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('Missing or insufficient permissions') || msg.includes('PERMISSION_DENIED')) {
      handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}`);
    }
    throw error;
  }
}

export async function fetchOwnerStaffListClient(): Promise<StaffMemberRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staff'), limit(200)));
    return snap.docs
      .map((d) => d.data() as StaffMemberRecord)
      .sort((a, b) => {
        if (a.department === 'owner' && b.department !== 'owner') return -1;
        if (b.department === 'owner' && a.department !== 'owner') return 1;
        return a.fullName.localeCompare(b.fullName);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'staff');
  }
}

export async function createStaffAccountClient(params: {
  fullName: string;
  email: string;
  department: StaffDepartment;
  actor: StaffMemberRecord;
  existingUid?: string;
  temporaryPassword?: string;
}): Promise<{ staff: StaffMemberRecord; resetEmailSent: boolean }> {
  const trimmedName = params.fullName.trim();
  const normalizedEmail = params.email.trim().toLowerCase();
  const hasTempPassword = Boolean(
    params.temporaryPassword && params.temporaryPassword.length >= 8
  );

  let newUid = params.existingUid?.trim() || '';
  let resetEmailSent = false;

  if (!newUid) {
    const secondaryName = `staffProvisioner_${Date.now()}`;
    const secondaryApp = initializeApp(firebaseConfig, secondaryName);
    const secondaryAuth = getAuth(secondaryApp);
    try {
      const cred = await createUserWithEmailAndPassword(
        secondaryAuth,
        normalizedEmail,
        hasTempPassword ? params.temporaryPassword! : generateEphemeralPassword()
      );
      newUid = cred.user.uid;
      if (hasTempPassword) {
        await sendEmailVerification(cred.user).catch(() => undefined);
      } else {
        await sendPasswordResetEmail(secondaryAuth, normalizedEmail);
        resetEmailSent = true;
      }
      await signOut(secondaryAuth);
    } finally {
      await deleteApp(secondaryApp).catch(() => undefined);
    }
  }

  const staffRef = doc(db, 'staff', newUid);
  const logId = generateId();
  const auditRef = doc(db, 'adminAuditLog', logId);

  const detailsSuffix = resetEmailSent
    ? ' and sent password setup email (password change required on first sign-in)'
    : hasTempPassword
      ? ' with temporary password (password change required on first sign-in)'
      : ' (password change required on first sign-in)';

  const batch = writeBatch(db);
  batch.set(staffRef, {
    uid: newUid,
    fullName: trimmedName,
    email: normalizedEmail,
    department: params.department,
    active: true,
    mustChangePassword: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdByUid: params.actor.uid,
  });

  batch.set(auditRef, {
    logId,
    action: 'staff_created',
    targetUid: newUid,
    targetEmail: normalizedEmail,
    targetName: trimmedName,
    actorUid: params.actor.uid,
    actorName: params.actor.fullName,
    details: `Created ${formatDepartmentLabel(params.department)} staff account${detailsSuffix}.`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staff/${newUid}`);
  }

  const createdSnap = await getDoc(staffRef);
  return {
    staff: createdSnap.data() as StaffMemberRecord,
    resetEmailSent,
  };
}

export async function updateStaffAccountClient(params: {
  target: StaffMemberRecord;
  fullName?: string;
  department?: StaffDepartment;
  active?: boolean;
  mustChangePassword?: boolean;
  actor: StaffMemberRecord;
}): Promise<StaffMemberRecord> {
  const { target, fullName, department, active, mustChangePassword, actor } = params;
  const nextName = fullName !== undefined ? fullName.trim() : target.fullName;
  const nextDept = department ?? (target.department as StaffDepartment);
  const nextActive = active !== undefined ? active : target.active;

  const staffRef = doc(db, 'staff', target.uid);
  const logId = generateId();
  const auditRef = doc(db, 'adminAuditLog', logId);

  const action: AdminAuditLogEntry['action'] =
    !nextActive && target.active
      ? 'staff_disabled'
      : nextActive && !target.active
        ? 'staff_reactivated'
        : 'staff_updated';

  const details =
    action === 'staff_disabled'
      ? 'Disabled staff access.'
      : action === 'staff_reactivated'
        ? 'Reactivated staff access.'
        : mustChangePassword === true &&
            fullName === undefined &&
            department === undefined &&
            active === undefined
          ? 'Required password change on next sign-in.'
          : `Updated profile (${formatDepartmentLabel(nextDept)}).`;

  const batch = writeBatch(db);
  batch.update(staffRef, {
    fullName: nextName,
    department: nextDept,
    active: nextActive,
    ...(mustChangePassword !== undefined ? { mustChangePassword } : {}),
    updatedAt: serverTimestamp(),
  });
  batch.set(auditRef, {
    logId,
    action,
    targetUid: target.uid,
    targetEmail: target.email,
    targetName: nextName,
    actorUid: actor.uid,
    actorName: actor.fullName,
    details,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staff/${target.uid}`);
  }

  const updatedSnap = await getDoc(staffRef);
  return updatedSnap.data() as StaffMemberRecord;
}

export async function completeFirstTimePasswordChange(params: {
  user: User;
  newPassword: string;
  currentPassword?: string;
}): Promise<StaffMemberRecord> {
  const { user, newPassword, currentPassword } = params;

  if (currentPassword && user.email) {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
  }

  await updatePassword(user, newPassword);
  await user.getIdToken(true);

  const staffRef = doc(db, 'staff', user.uid);
  try {
    await updateDoc(staffRef, {
      mustChangePassword: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staff/${user.uid}`);
  }

  const updatedSnap = await getDoc(staffRef);
  return updatedSnap.data() as StaffMemberRecord;
}

export async function sendStaffResetEmailClient(params: {
  target: StaffMemberRecord;
  actor: StaffMemberRecord;
}): Promise<void> {
  await sendPasswordResetEmail(auth, params.target.email);

  const logId = generateId();
  try {
    await writeBatch(db)
      .set(doc(db, 'adminAuditLog', logId), {
        logId,
        action: 'password_reset_link_created',
        targetUid: params.target.uid,
        targetEmail: params.target.email,
        targetName: params.target.fullName,
        actorUid: params.actor.uid,
        actorName: params.actor.fullName,
        details: 'Sent password reset email.',
        createdAt: serverTimestamp(),
      })
      .commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `adminAuditLog/${logId}`);
  }
}

export async function fetchOwnerHistoryClient(filters: {
  roomId?: string;
  staffUid?: string;
  date?: string;
  q?: string;
}): Promise<RoomHistoryEntry[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'roomHistory'), orderBy('createdAt', 'desc'), limit(400))
    );
    const search = (filters.q ?? '').trim().toLowerCase();

    return snap.docs
      .map((d) => d.data() as RoomHistoryEntry)
      .filter((entry) => {
        if (filters.roomId && entry.roomId !== filters.roomId) return false;
        if (filters.staffUid && entry.actorUid !== filters.staffUid) return false;
        if (filters.date && getLagosDateKey(entry.createdAt) !== filters.date) return false;
        if (search) {
          const haystack = `${entry.roomId} ${entry.actorName} ${entry.actorDepartment} ${entry.field} ${entry.oldValue ?? ''} ${entry.newValue}`.toLowerCase();
          if (!haystack.includes(search)) return false;
        }
        return true;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'roomHistory');
  }
}

export async function fetchOwnerAuditLogClient(): Promise<AdminAuditLogEntry[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'adminAuditLog'), orderBy('createdAt', 'desc'), limit(250))
    );
    return snap.docs.map((d) => d.data() as AdminAuditLogEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'adminAuditLog');
  }
}
