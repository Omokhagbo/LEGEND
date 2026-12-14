import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeRoomTotals,
  filterRooms,
  formatLagosDateTime,
  ROOM_DEFINITIONS,
  sortRooms,
} from '../shared/hotel.ts';
import { HttpError, InMemoryHotelStore } from '../server/roomEngine.ts';

const OWNER_UID = 'owner-fixed-uid-001';

test('1. Exactly 31 room IDs with leading zeros preserved, sorted, and seeded idempotently', () => {
  const store = new InMemoryHotelStore(OWNER_UID);
  const seededCount = store.seedMissingRooms();
  assert.equal(seededCount, 31);

  const owner = store.setupOwner({
    uid: OWNER_UID,
    email: 'owner@legendhotel.com',
    fullName: 'Chief Owner',
    nowIso: '2026-12-13T10:00:00.000Z',
  });

  const rooms = store.getRoomsForActor(owner.uid);
  assert.equal(rooms.length, 31);
  assert.deepEqual(
    rooms.map((r) => r.roomId),
    [
      'P037', 'P039', 'P040', 'P041', 'P042', 'P043', 'P045',
      'P237', 'P239', 'P240', 'P241', 'P242', 'P243', 'P245',
      'P337', 'P339', 'P340', 'P341', 'P342', 'P343', 'P345',
      'P437', 'P439', 'P440', 'P441', 'P442', 'P443', 'P445',
      'P537', 'P539', 'P541',
    ]
  );

  // All rooms start with null statuses
  for (const room of rooms) {
    assert.equal(room.housekeeping, null);
    assert.equal(room.frontOffice, null);
    assert.equal(room.housekeepingVersion, 0);
    assert.equal(room.frontOfficeVersion, 0);
  }

  // Update a room then run seedMissingRooms again — existing data must NEVER be reset
  store.updateRoom(
    owner.uid,
    {
      roomId: 'P037',
      field: 'housekeeping',
      newValue: 'Inspected',
      expectedVersion: 0,
      mutationId: 'mut-seed-check-1',
    },
    '2026-12-13T10:05:00.000Z'
  );
  const reseeded = store.seedMissingRooms();
  assert.equal(reseeded, 0);
  assert.equal(store.rooms.get('P037')?.housekeeping, 'Inspected');
  assert.equal(store.rooms.get('P037')?.housekeepingVersion, 1);
});

test('2. Owner-only provisioning and blocked second administrator creation', () => {
  const store = new InMemoryHotelStore(OWNER_UID);
  store.seedMissingRooms();
  store.setupOwner({
    uid: OWNER_UID,
    email: 'owner@legendhotel.com',
    fullName: 'Chief Owner',
    nowIso: '2026-12-13T10:00:00.000Z',
  });

  // Wrong UID cannot claim owner
  assert.throws(
    () =>
      store.setupOwner({
        uid: 'attacker-uid',
        email: 'attacker@legendhotel.com',
        fullName: 'Attacker',
        nowIso: '2026-12-13T10:01:00.000Z',
      }),
    (err: unknown) => err instanceof HttpError && err.status === 403
  );

  // Owner cannot create a second owner/admin staff account
  assert.throws(
    () =>
      store.createStaff(
        OWNER_UID,
        { fullName: 'Second Admin', email: 'admin2@legendhotel.com', department: 'owner' },
        'uid-admin-2',
        '2026-12-13T10:02:00.000Z'
      ),
    (err: unknown) => err instanceof HttpError && err.status === 400 && err.code === 'INVALID_DEPARTMENT'
  );

  // Owner creates Housekeeping and Front Office staff
  const hk = store.createStaff(
    OWNER_UID,
    { fullName: 'Amina Bello', email: 'amina@legendhotel.com', department: 'housekeeping' },
    'uid-hk-1',
    '2026-12-13T10:03:00.000Z'
  );
  assert.equal(hk.department, 'housekeeping');

  // Non-owner staff cannot create accounts
  assert.throws(
    () =>
      store.createStaff(
        hk.uid,
        { fullName: 'Unauthorized', email: 'x@legendhotel.com', department: 'front_office' },
        'uid-x',
        '2026-12-13T10:04:00.000Z'
      ),
    (err: unknown) => err instanceof HttpError && err.status === 403
  );

  // Staff management actions are logged in owner audit log
  assert.equal(store.auditLog.length, 2);
  assert.equal(store.auditLog[0].action, 'staff_created');
});

test('3. Public sign-up and unprovisioned accounts are blocked', () => {
  const store = new InMemoryHotelStore(OWNER_UID);
  store.seedMissingRooms();

  assert.throws(
    () => store.publicSignupAttempt(),
    (err: unknown) => err instanceof HttpError && err.status === 403 && err.code === 'SIGNUP_DISABLED'
  );

  assert.throws(
    () => store.getRoomsForActor('unprovisioned-uid'),
    (err: unknown) => err instanceof HttpError && err.status === 403 && err.code === 'ACCOUNT_NOT_PROVISIONED'
  );
});

test('4. Disabled accounts immediately lose read and write access, including existing sessions', () => {
  const store = new InMemoryHotelStore(OWNER_UID);
  store.seedMissingRooms();
  store.setupOwner({
    uid: OWNER_UID,
    email: 'owner@legendhotel.com',
    fullName: 'Chief Owner',
    nowIso: '2026-12-13T10:00:00.000Z',
  });

  const hk = store.createStaff(
    OWNER_UID,
    { fullName: 'Tunde Ade', email: 'tunde@legendhotel.com', department: 'housekeeping' },
    'uid-hk-2',
    '2026-12-13T10:05:00.000Z'
  );

  const tokenIssuedBeforeDisable = 1_700_000_000_000;
  assert.equal(store.getRoomsForActor(hk.uid, tokenIssuedBeforeDisable).length, 31);

  // Owner disables Tunde at 1_700_000_010_000
  store.updateStaff(
    OWNER_UID,
    { targetUid: hk.uid, active: false },
    '2026-12-13T10:10:00.000Z',
    1_700_000_010_000
  );

  // Existing session token cannot read or write
  assert.throws(
    () => store.getRoomsForActor(hk.uid, tokenIssuedBeforeDisable),
    (err: unknown) => err instanceof HttpError && err.status === 401
  );

  assert.throws(
    () =>
      store.updateRoom(
        hk.uid,
        {
          roomId: 'P237',
          field: 'housekeeping',
          newValue: 'Clean',
          expectedVersion: 0,
          mutationId: 'mut-disabled-1',
        },
        '2026-12-13T10:11:00.000Z',
        1_700_000_020_000
      ),
    (err: unknown) => err instanceof HttpError && err.status === 403 && err.code === 'ACCOUNT_DISABLED'
  );

  // Reactivate restores access
  store.updateStaff(
    OWNER_UID,
    { targetUid: hk.uid, active: true },
    '2026-12-13T10:12:00.000Z',
    1_700_000_030_000
  );
  assert.equal(store.getRoomsForActor(hk.uid, 1_700_000_040_000).length, 31);
});

test('5. Role restrictions and independent Housekeeping / Front Office fields', () => {
  const store = new InMemoryHotelStore(OWNER_UID);
  store.seedMissingRooms();
  store.setupOwner({
    uid: OWNER_UID,
    email: 'owner@legendhotel.com',
    fullName: 'Chief Owner',
    nowIso: '2026-12-13T10:00:00.000Z',
  });

  const hk = store.createStaff(
    OWNER_UID,
    { fullName: 'HK Staff', email: 'hk@legendhotel.com', department: 'housekeeping' },
    'uid-hk',
    '2026-12-13T10:01:00.000Z'
  );
  const fo = store.createStaff(
    OWNER_UID,
    { fullName: 'FO Staff', email: 'fo@legendhotel.com', department: 'front_office' },
    'uid-fo',
    '2026-12-13T10:01:00.000Z'
  );

  // Housekeeping cannot edit Front Office
  assert.throws(
    () =>
      store.updateRoom(
        hk.uid,
        {
          roomId: 'P037',
          field: 'frontOffice',
          newValue: 'Occupied',
          expectedVersion: 0,
          mutationId: 'mut-role-1',
        },
        '2026-12-13T10:05:00.000Z'
      ),
    (err: unknown) => err instanceof HttpError && err.status === 403 && err.code === 'ROLE_FORBIDDEN'
  );

  // Front Office cannot edit Housekeeping
  assert.throws(
    () =>
      store.updateRoom(
        fo.uid,
        {
          roomId: 'P037',
          field: 'housekeeping',
          newValue: 'Dirty',
          expectedVersion: 0,
          mutationId: 'mut-role-2',
        },
        '2026-12-13T10:05:00.000Z'
      ),
    (err: unknown) => err instanceof HttpError && err.status === 403 && err.code === 'ROLE_FORBIDDEN'
  );

  // Updating one field never infers or alters the other
  store.updateRoom(
    hk.uid,
    {
      roomId: 'P037',
      field: 'housekeeping',
      newValue: 'Dirty',
      expectedVersion: 0,
      mutationId: 'mut-role-3',
    },
    '2026-12-13T10:06:00.000Z'
  );
  assert.equal(store.rooms.get('P037')?.housekeeping, 'Dirty');
  assert.equal(store.rooms.get('P037')?.frontOffice, null);
});

test('6. Filter logic (OR within groups, AND between groups) and strict totals', () => {
  const rooms = sortRooms(
    ROOM_DEFINITIONS.map((def) => ({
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
    }))
  );

  // Unset rooms must NOT be counted as Vacant or Inspected
  const initialTotals = computeRoomTotals(rooms);
  assert.deepEqual(initialTotals, {
    total: 31,
    occupied: 0,
    vacant: 0,
    vacantAndInspected: 0,
    vacantDirty: 0,
    vacantClean: 0,
  });

  // Unset rooms are shown when filters are empty
  assert.equal(
    filterRooms(rooms, { search: '', floors: [], housekeeping: [], frontOffice: [] }).length,
    31
  );

  // Set sample statuses
  rooms[0].housekeeping = 'Inspected'; // P037 Ground
  rooms[0].frontOffice = 'Vacant';
  rooms[1].housekeeping = 'Clean'; // P039 Ground
  rooms[1].frontOffice = 'Vacant';
  rooms[2].housekeeping = 'Dirty'; // P040 Ground
  rooms[2].frontOffice = 'Vacant';
  rooms[7].housekeeping = 'Inspected'; // P237 Second
  rooms[7].frontOffice = 'Occupied';

  const updatedTotals = computeRoomTotals(rooms);
  assert.deepEqual(updatedTotals, {
    total: 31,
    occupied: 1,
    vacant: 3,
    vacantAndInspected: 1,
    vacantDirty: 1,
    vacantClean: 1,
  });

  // OR within floor group (Ground OR Second = 14) AND housekeeping (Inspected OR Clean = 3)
  const filtered = filterRooms(rooms, {
    search: '',
    floors: ['Ground', 'Second'],
    housekeeping: ['Inspected', 'Clean'],
    frontOffice: [],
  });
  assert.deepEqual(
    filtered.map((r) => r.roomId),
    ['P037', 'P039', 'P237']
  );

  // Search narrows within active filter groups
  const searched = filterRooms(rooms, {
    search: '039',
    floors: ['Ground', 'Second'],
    housekeeping: ['Inspected', 'Clean'],
    frontOffice: [],
  });
  assert.deepEqual(
    searched.map((r) => r.roomId),
    ['P039']
  );
});

test('7. History attribution, Africa/Lagos formatting, and preservation after staff disable', () => {
  const store = new InMemoryHotelStore(OWNER_UID);
  store.seedMissingRooms();
  store.setupOwner({
    uid: OWNER_UID,
    email: 'owner@legendhotel.com',
    fullName: 'Chief Owner',
    nowIso: '2026-12-13T10:00:00.000Z',
  });

  const fo = store.createStaff(
    OWNER_UID,
    { fullName: 'Chidi Okafor', email: 'chidi@legendhotel.com', department: 'front_office' },
    'uid-fo-1',
    '2026-12-13T10:01:00.000Z'
  );

  store.updateRoom(
    fo.uid,
    {
      roomId: 'P541',
      field: 'frontOffice',
      newValue: 'Occupied',
      expectedVersion: 0,
      mutationId: 'mut-hist-1',
    },
    '2026-12-13T18:30:00.000Z'
  );

  // Disable Chidi — history MUST remain preserved
  store.updateStaff(OWNER_UID, { targetUid: fo.uid, active: false }, '2026-12-13T19:00:00.000Z');

  assert.equal(store.history.length, 1);
  assert.deepEqual(
    {
      roomId: store.history[0].roomId,
      field: store.history[0].field,
      oldValue: store.history[0].oldValue,
      newValue: store.history[0].newValue,
      actorUid: store.history[0].actorUid,
      actorName: store.history[0].actorName,
      actorDepartment: store.history[0].actorDepartment,
    },
    {
      roomId: 'P541',
      field: 'frontOffice',
      oldValue: null,
      newValue: 'Occupied',
      actorUid: 'uid-fo-1',
      actorName: 'Chidi Okafor',
      actorDepartment: 'Front Office',
    }
  );

  // Africa/Lagos is UTC+1 -> 18:30 UTC == 19:30 WAT
  const formatted = formatLagosDateTime('2026-12-13T18:30:00.000Z');
  assert.match(formatted, /19:30:00 WAT$/);
});

test('8. Simultaneous edits to different fields succeed; stale same-field edits conflict; no-ops and retries deduplicate', () => {
  const store = new InMemoryHotelStore(OWNER_UID);
  store.seedMissingRooms();
  store.setupOwner({
    uid: OWNER_UID,
    email: 'owner@legendhotel.com',
    fullName: 'Chief Owner',
    nowIso: '2026-12-13T10:00:00.000Z',
  });

  const hk = store.createStaff(
    OWNER_UID,
    { fullName: 'Amina HK', email: 'amina@legendhotel.com', department: 'housekeeping' },
    'uid-hk-sim',
    '2026-12-13T10:01:00.000Z'
  );
  const fo = store.createStaff(
    OWNER_UID,
    { fullName: 'Bola FO', email: 'bola@legendhotel.com', department: 'front_office' },
    'uid-fo-sim',
    '2026-12-13T10:01:00.000Z'
  );

  // Both read P340 when both versions are 0
  // Housekeeping saves Clean at housekeepingVersion 0
  const r1 = store.updateRoom(
    hk.uid,
    {
      roomId: 'P340',
      field: 'housekeeping',
      newValue: 'Clean',
      expectedVersion: 0,
      mutationId: 'mut-sim-hk-1',
    },
    '2026-12-13T11:00:00.000Z'
  );
  assert.equal(r1.room.housekeeping, 'Clean');
  assert.equal(r1.room.housekeepingVersion, 1);

  // Front Office saves Vacant at frontOfficeVersion 0 (even after HK updated!) -> MUST SUCCEED
  const r2 = store.updateRoom(
    fo.uid,
    {
      roomId: 'P340',
      field: 'frontOffice',
      newValue: 'Vacant',
      expectedVersion: 0,
      mutationId: 'mut-sim-fo-1',
    },
    '2026-12-13T11:00:05.000Z'
  );
  assert.equal(r2.room.housekeeping, 'Clean');
  assert.equal(r2.room.frontOffice, 'Vacant');
  assert.equal(r2.room.frontOfficeVersion, 1);

  // Stale edit on housekeeping with expectedVersion 0 -> MUST return 409 conflict with latestRoom
  assert.throws(
    () =>
      store.updateRoom(
        OWNER_UID,
        {
          roomId: 'P340',
          field: 'housekeeping',
          newValue: 'Pickup',
          expectedVersion: 0,
          mutationId: 'mut-stale-hk-1',
        },
        '2026-12-13T11:01:00.000Z'
      ),
    (err: unknown) =>
      err instanceof HttpError &&
      err.status === 409 &&
      err.code === 'VERSION_CONFLICT' &&
      err.latestRoom?.housekeeping === 'Clean'
  );

  // No-op change (Clean -> Clean) -> ignored, no extra history entry
  const noopRes = store.updateRoom(
    hk.uid,
    {
      roomId: 'P340',
      field: 'housekeeping',
      newValue: 'Clean',
      expectedVersion: 1,
      mutationId: 'mut-noop-1',
    },
    '2026-12-13T11:02:00.000Z'
  );
  assert.equal(noopRes.noop, true);
  assert.equal(noopRes.room.housekeepingVersion, 1);
  assert.equal(store.history.length, 2);

  // Retried request with same mutationId -> deduplicated
  const retryTarget = store.updateRoom(
    hk.uid,
    {
      roomId: 'P340',
      field: 'housekeeping',
      newValue: 'Inspected',
      expectedVersion: 1,
      mutationId: 'mut-retry-1',
    },
    '2026-12-13T11:03:00.000Z'
  );
  assert.equal(retryTarget.room.housekeepingVersion, 2);

  const retried = store.updateRoom(
    hk.uid,
    {
      roomId: 'P340',
      field: 'housekeeping',
      newValue: 'Inspected',
      expectedVersion: 1,
      mutationId: 'mut-retry-1',
    },
    '2026-12-13T11:03:02.000Z'
  );
  assert.equal(retried.deduplicated, true);
  assert.equal(retried.room.housekeepingVersion, 2);
  assert.equal(store.history.length, 3);
});
