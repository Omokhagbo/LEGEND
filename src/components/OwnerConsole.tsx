import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  KeyRound,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';
import {
  formatDepartmentLabel,
  formatLagosDateTime,
  ROOM_DEFINITIONS,
  STAFF_DEPARTMENTS,
  type AdminAuditLogEntry,
  type RoomHistoryEntry,
  type StaffDepartment,
  type StaffMemberRecord,
} from '../../shared/hotel.ts';
import {
  createStaffAccountClient,
  fetchOwnerAuditLogClient,
  fetchOwnerHistoryClient,
  fetchOwnerStaffListClient,
  seedMissingRoomsClient,
  sendStaffResetEmailClient,
  updateStaffAccountClient,
} from '../lib/firebaseService';
import { getStatusStyle } from './statusStyles';

interface OwnerConsoleProps {
  roomCount: number;
  isOffline: boolean;
  owner: StaffMemberRecord;
}

type OwnerTab = 'staff' | 'history' | 'audit';

export function OwnerConsole({ roomCount, isOffline, owner }: OwnerConsoleProps) {
  const [activeTab, setActiveTab] = useState<OwnerTab>('staff');

  // Staff management state
  const [staff, setStaff] = useState<StaffMemberRecord[]>([]);
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [staffNotice, setStaffNotice] = useState<string | null>(null);

  // Create staff form state (no admin/owner role option!)
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDept, setNewDept] = useState<StaffDepartment>('housekeeping');
  const [tempPassword, setTempPassword] = useState('');
  const [existingUid, setExistingUid] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit staff row state
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDept, setEditDept] = useState<StaffDepartment>('housekeeping');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Seed rooms state
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);

  // Global searchable history state
  const [historyEntries, setHistoryEntries] = useState<RoomHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyRoomFilter, setHistoryRoomFilter] = useState('');
  const [historyStaffFilter, setHistoryStaffFilter] = useState('');
  const [historyDateFilter, setHistoryDateFilter] = useState('');
  const [historySearch, setHistorySearch] = useState('');

  // Admin audit log state
  const [auditEntries, setAuditEntries] = useState<AdminAuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    setStaffLoading(true);
    setStaffError(null);
    try {
      const list = await fetchOwnerStaffListClient();
      setStaff(list);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Unable to load staff list.');
    } finally {
      setStaffLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const entries = await fetchOwnerHistoryClient({
        roomId: historyRoomFilter,
        staffUid: historyStaffFilter,
        date: historyDateFilter,
        q: historySearch,
      });
      setHistoryEntries(entries);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to load room history.');
    } finally {
      setHistoryLoading(false);
    }
  }, [historyRoomFilter, historyStaffFilter, historyDateFilter, historySearch]);

  const loadAuditLog = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const entries = await fetchOwnerAuditLogClient();
      setAuditEntries(entries);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Unable to load audit log.');
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  useEffect(() => {
    if (activeTab === 'history') {
      loadHistory();
    } else if (activeTab === 'audit') {
      loadAuditLog();
    }
  }, [activeTab, loadHistory, loadAuditLog]);

  async function handleSeedRooms() {
    setSeeding(true);
    setSeedMessage(null);
    setStaffError(null);
    try {
      const res = await seedMissingRoomsClient();
      setSeedMessage(
        res.seeded > 0
          ? `Seeded ${res.seeded} missing room(s). All ${res.total} P Rooms are ready.`
          : `Verified all ${res.total} P Rooms exist. No existing data was changed.`
      );
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Failed to seed missing rooms.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    setStaffError(null);
    setStaffNotice(null);

    if (!newName.trim() || !newEmail.trim()) {
      setStaffError('Full name and work email are required.');
      return;
    }

    const trimmedExistingUid = existingUid.trim();
    const enteredTempPass = tempPassword;
    if (!trimmedExistingUid && enteredTempPass && enteredTempPass.length < 8) {
      setStaffError(
        'Temporary password must be at least 8 characters, or leave blank to email a password setup link.'
      );
      return;
    }

    setCreating(true);
    try {
      const res = await createStaffAccountClient({
        fullName: newName.trim(),
        email: newEmail.trim(),
        department: newDept,
        actor: owner,
        existingUid: trimmedExistingUid || undefined,
        temporaryPassword: !trimmedExistingUid && enteredTempPass ? enteredTempPass : undefined,
      });
      setStaff((prev) => [...prev, res.staff]);
      setNewName('');
      setNewEmail('');
      setTempPassword('');
      setExistingUid('');
      setStaffNotice(
        res.resetEmailSent
          ? `Provisioned ${res.staff.fullName} and sent a password setup email to ${res.staff.email}. They will be prompted to set a personal password on first sign-in.`
          : enteredTempPass
            ? `Provisioned ${res.staff.fullName} (${res.staff.email}) with the temporary password. They will be prompted to change it on first sign-in.`
            : `Provisioned ${res.staff.fullName} (${res.staff.email}). They will be prompted to change their password on first sign-in.`
      );
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/email-already-in-use') {
        setStaffError(
          'This email already exists in Firebase Authentication. Paste their User UID from Firebase Console into "Existing Auth UID" below to provision their profile.'
        );
      } else if (code === 'auth/weak-password') {
        setStaffError('Temporary password is too weak. Choose at least 8 characters.');
      } else if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
        setStaffError(
          'Public sign-up is disabled in Firebase Authentication. Create the user in Firebase Console → Authentication → Users, then paste their UID into "Existing Auth UID" below.'
        );
      } else {
        setStaffError(err instanceof Error ? err.message : 'Could not create staff account.');
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveEdit(member: StaffMemberRecord) {
    setBusyUid(member.uid);
    setStaffError(null);
    setStaffNotice(null);
    try {
      const updated = await updateStaffAccountClient({
        target: member,
        fullName: editName.trim(),
        department: editDept,
        actor: owner,
      });
      setStaff((prev) => prev.map((m) => (m.uid === member.uid ? updated : m)));
      setEditingUid(null);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not update staff member.');
    } finally {
      setBusyUid(null);
    }
  }

  async function handleToggleActive(member: StaffMemberRecord) {
    setBusyUid(member.uid);
    setStaffError(null);
    setStaffNotice(null);
    try {
      const updated = await updateStaffAccountClient({
        target: member,
        active: !member.active,
        actor: owner,
      });
      setStaff((prev) => prev.map((m) => (m.uid === member.uid ? updated : m)));
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not change account access.');
    } finally {
      setBusyUid(null);
    }
  }

  async function handleResetEmail(member: StaffMemberRecord) {
    setBusyUid(member.uid);
    setStaffError(null);
    setStaffNotice(null);
    try {
      await sendStaffResetEmailClient({ target: member, actor: owner });
      setStaffNotice(`Password reset email sent to ${member.email}.`);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not send password reset email.');
    } finally {
      setBusyUid(null);
    }
  }

  async function handleRequirePasswordChange(member: StaffMemberRecord) {
    setBusyUid(member.uid);
    setStaffError(null);
    setStaffNotice(null);
    try {
      const updated = await updateStaffAccountClient({
        target: member,
        mustChangePassword: true,
        actor: owner,
      });
      setStaff((prev) => prev.map((m) => (m.uid === member.uid ? updated : m)));
      setStaffNotice(
        `${member.fullName} will be prompted to change their password on next sign-in.`
      );
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not require password change.');
    } finally {
      setBusyUid(null);
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Console Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCD2C0] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('staff')}
            className={`min-h-[40px] px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
              activeTab === 'staff'
                ? 'bg-[#0B1C33] text-[#FAF7F0]'
                : 'bg-white border border-[#DCD2C0] text-[#0B1C33] hover:bg-[#F3EDE2]'
            }`}
          >
            Staff Accounts
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`min-h-[40px] px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
              activeTab === 'history'
                ? 'bg-[#0B1C33] text-[#FAF7F0]'
                : 'bg-white border border-[#DCD2C0] text-[#0B1C33] hover:bg-[#F3EDE2]'
            }`}
          >
            Searchable History
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`min-h-[40px] px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
              activeTab === 'audit'
                ? 'bg-[#0B1C33] text-[#FAF7F0]'
                : 'bg-white border border-[#DCD2C0] text-[#0B1C33] hover:bg-[#F3EDE2]'
            }`}
          >
            Account Audit Log
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono-tabular text-xs font-medium text-[#475569]">
            {roomCount} / {ROOM_DEFINITIONS.length} P Rooms active
          </span>
          {roomCount < ROOM_DEFINITIONS.length && (
            <button
              type="button"
              disabled={seeding || isOffline}
              onClick={handleSeedRooms}
              className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#9A7835] text-white text-xs font-semibold hover:bg-[#82642B] disabled:opacity-50"
            >
              {seeding ? 'Seeding...' : 'Seed Missing Rooms'}
            </button>
          )}
        </div>
      </div>

      {seedMessage && (
        <div className="p-3.5 rounded-md bg-[#F0FDF4] border border-[#86EFAC] text-sm text-[#166534]">
          {seedMessage}
        </div>
      )}

      {/* TAB 1: Staff Accounts */}
      {activeTab === 'staff' && (
        <div className="space-y-6">
          {staffError && (
            <div role="alert" className="p-3.5 rounded-md bg-[#FEF2F2] border border-[#FCA5A5] text-sm text-[#991B1B]">
              {staffError}
            </div>
          )}

          {staffNotice && (
            <div className="p-3.5 rounded-md bg-[#F0FDF4] border border-[#86EFAC] text-sm text-[#166534]">
              {staffNotice}
            </div>
          )}

          {/* Create Staff Form */}
          <section className="bg-white border border-[#DCD2C0] rounded-lg p-5">
            <h2 className="text-base font-bold text-[#0B1C33] flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#9A7835]" />
              Provision Staff Account
            </h2>
            <p className="mt-1 text-xs text-[#475569]">
              Create Housekeeping or Front Office accounts. Leave Temporary Password blank to email a password setup link, or set an initial password (min 8 characters) — all new users are prompted to change their password on first sign-in. Only the Admin holds administrative privileges.
            </p>

            <form onSubmit={handleCreateStaff} className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
              <div>
                <label htmlFor="staff-fullname" className="block text-xs font-semibold text-[#0B1C33] mb-1">
                  Full Name
                </label>
                <input
                  id="staff-fullname"
                  type="text"
                  required
                  maxLength={100}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Amina Bello"
                  className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33]"
                />
              </div>

              <div>
                <label htmlFor="staff-email" className="block text-xs font-semibold text-[#0B1C33] mb-1">
                  Work Email
                </label>
                <input
                  id="staff-email"
                  type="email"
                  required
                  maxLength={254}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="amina@legendhotel.com"
                  className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33]"
                />
              </div>

              <div>
                <label htmlFor="staff-dept" className="block text-xs font-semibold text-[#0B1C33] mb-1">
                  Department
                </label>
                <select
                  id="staff-dept"
                  value={newDept}
                  onChange={(e) => setNewDept(e.target.value as StaffDepartment)}
                  className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33]"
                >
                  {STAFF_DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {formatDepartmentLabel(dept)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="staff-temp-password" className="block text-xs font-semibold text-[#0B1C33] mb-1">
                  Temporary Password (optional)
                </label>
                <input
                  id="staff-temp-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  disabled={Boolean(existingUid.trim())}
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="Leave blank to email setup link"
                  className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33] disabled:bg-[#F8FAFC] disabled:text-[#94A3B8]"
                />
              </div>

              <div>
                <label htmlFor="staff-uid" className="block text-xs font-semibold text-[#0B1C33] mb-1">
                  Existing Auth UID (optional)
                </label>
                <input
                  id="staff-uid"
                  type="text"
                  maxLength={128}
                  value={existingUid}
                  onChange={(e) => setExistingUid(e.target.value)}
                  placeholder="Leave blank to auto-create"
                  className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33]"
                />
              </div>

              <button
                type="submit"
                disabled={creating || isOffline}
                className="min-h-[44px] px-4 py-2.5 rounded-md bg-[#0B1C33] text-[#FAF7F0] text-sm font-semibold hover:bg-[#162D4C] disabled:opacity-50"
              >
                {creating ? 'Creating...' : 'Create Staff Account'}
              </button>
            </form>
          </section>

          {/* Staff Table */}
          <section className="bg-white border border-[#DCD2C0] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#ECE6DA] flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#0B1C33]">Provisioned Accounts</h2>
              <button
                type="button"
                onClick={loadStaff}
                disabled={staffLoading}
                className="min-h-[36px] px-3 py-1.5 rounded border border-[#CBD5E1] text-xs font-semibold text-[#0B1C33] hover:bg-[#FAF7F0] inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${staffLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {staffLoading ? (
              <div className="p-6 text-center text-sm text-[#475569]">Loading accounts...</div>
            ) : staff.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#475569]">No staff accounts found.</div>
            ) : (
              <div className="divide-y divide-[#ECE6DA]">
                {staff.map((member) => {
                  const isOwnerAccount = member.department === 'owner';
                  const isEditing = editingUid === member.uid;
                  const isBusy = busyUid === member.uid;

                  return (
                    <div
                      key={member.uid}
                      className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      {isEditing ? (
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            aria-label="Edit full name"
                            className="min-h-[40px] px-3 py-1.5 border border-[#CBD5E1] rounded text-sm"
                          />
                          <select
                            value={editDept}
                            onChange={(e) => setEditDept(e.target.value as StaffDepartment)}
                            aria-label="Edit department"
                            className="min-h-[40px] px-3 py-1.5 border border-[#CBD5E1] rounded text-sm"
                          >
                            {STAFF_DEPARTMENTS.map((dept) => (
                              <option key={dept} value={dept}>
                                {formatDepartmentLabel(dept)}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy || isOffline}
                              onClick={() => handleSaveEdit(member)}
                              className="min-h-[40px] px-3.5 py-1.5 rounded bg-[#0B1C33] text-white text-xs font-semibold"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingUid(null)}
                              className="min-h-[40px] px-3 py-1.5 rounded border border-[#CBD5E1] text-xs font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-sm font-bold text-[#0B1C33]">{member.fullName}</span>
                            <span className="text-xs font-medium text-[#475569]">
                              {formatDepartmentLabel(member.department)}
                            </span>
                            <span
                              className={`text-xs font-semibold ${
                                member.active ? 'text-[#166534]' : 'text-[#991B1B]'
                              }`}
                            >
                              {member.active ? 'Active' : 'Disabled'}
                            </span>
                            {member.mustChangePassword && (
                              <span className="text-xs font-medium text-[#B45309]">
                                Password change pending
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#475569] font-mono-tabular break-all">
                            {member.email}
                          </div>
                        </div>
                      )}

                      {!isOwnerAccount && !isEditing && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy || isOffline}
                            onClick={() => {
                              setEditingUid(member.uid);
                              setEditName(member.fullName);
                              setEditDept(member.department as StaffDepartment);
                            }}
                            className="min-h-[40px] px-3 py-1.5 rounded border border-[#CBD5E1] bg-white text-xs font-semibold text-[#0B1C33] hover:bg-[#FAF7F0]"
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            disabled={isBusy || isOffline}
                            onClick={() => handleResetEmail(member)}
                            className="min-h-[40px] px-3 py-1.5 rounded border border-[#CBD5E1] bg-white text-xs font-semibold text-[#0B1C33] hover:bg-[#FAF7F0] inline-flex items-center gap-1.5"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-[#9A7835]" />
                            Send reset email
                          </button>

                          {!member.mustChangePassword && (
                            <button
                              type="button"
                              disabled={isBusy || isOffline}
                              onClick={() => handleRequirePasswordChange(member)}
                              className="min-h-[40px] px-3 py-1.5 rounded border border-[#CBD5E1] bg-white text-xs font-semibold text-[#0B1C33] hover:bg-[#FAF7F0]"
                            >
                              Require password change
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy || isOffline}
                            onClick={() => handleToggleActive(member)}
                            className={`min-h-[40px] px-3 py-1.5 rounded border text-xs font-semibold inline-flex items-center gap-1.5 ${
                              member.active
                                ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B] hover:bg-[#FEE2E2]'
                                : 'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] hover:bg-[#DCFCE7]'
                            }`}
                          >
                            {member.active ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                Disable
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                Reactivate
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Owner-only Searchable Global History */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <section className="bg-white border border-[#DCD2C0] rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label htmlFor="hist-search" className="block text-xs font-semibold text-[#0B1C33] mb-1">
                Keyword
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="hist-search"
                  type="search"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Room, name, status..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 border border-[#CBD5E1] rounded-md text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="hist-room" className="block text-xs font-semibold text-[#0B1C33] mb-1">
                Room
              </label>
              <select
                id="hist-room"
                value={historyRoomFilter}
                onChange={(e) => setHistoryRoomFilter(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-[#CBD5E1] rounded-md text-sm"
              >
                <option value="">All 31 rooms</option>
                {ROOM_DEFINITIONS.map((r) => (
                  <option key={r.roomId} value={r.roomId}>
                    {r.roomId} ({r.floor})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="hist-staff" className="block text-xs font-semibold text-[#0B1C33] mb-1">
                Staff Member
              </label>
              <select
                id="hist-staff"
                value={historyStaffFilter}
                onChange={(e) => setHistoryStaffFilter(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-[#CBD5E1] rounded-md text-sm"
              >
                <option value="">All staff</option>
                {staff.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.fullName} ({formatDepartmentLabel(m.department)}{m.active ? '' : ' · Disabled'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="hist-date" className="block text-xs font-semibold text-[#0B1C33] mb-1">
                Date (Africa/Lagos)
              </label>
              <input
                id="hist-date"
                type="date"
                value={historyDateFilter}
                onChange={(e) => setHistoryDateFilter(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-[#CBD5E1] rounded-md text-sm"
              />
            </div>

            <button
              type="button"
              onClick={loadHistory}
              disabled={historyLoading}
              className="min-h-[42px] px-4 py-2 rounded-md bg-[#0B1C33] text-[#FAF7F0] text-sm font-semibold hover:bg-[#162D4C]"
            >
              {historyLoading ? 'Searching...' : 'Search History'}
            </button>
          </section>

          {historyError && (
            <div role="alert" className="p-3.5 rounded-md bg-[#FEF2F2] border border-[#FCA5A5] text-sm text-[#991B1B]">
              {historyError}
            </div>
          )}

          <section className="bg-white border border-[#DCD2C0] rounded-lg overflow-hidden">
            {historyLoading ? (
              <div className="p-6 text-center text-sm text-[#475569]">Loading room history...</div>
            ) : historyEntries.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#475569]">
                No room changes match these filters.
              </div>
            ) : (
              <div className="divide-y divide-[#ECE6DA]">
                {historyEntries.map((entry) => {
                  const oldStyle = getStatusStyle(entry.oldValue);
                  const newStyle = getStatusStyle(entry.newValue);
                  return (
                    <div
                      key={entry.entryId}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono-tabular text-sm font-bold text-[#0B1C33]">
                            {entry.roomId}
                          </span>
                          <span className="text-xs font-semibold text-[#475569]">
                            {entry.field === 'housekeeping' ? 'Housekeeping' : 'Front Office'}
                          </span>
                          <span className="font-mono-tabular text-xs text-[#64748B]">
                            {formatLagosDateTime(entry.createdAt)}
                          </span>
                        </div>
                        <div className="text-xs text-[#475569]">
                          <span className="font-semibold text-[#0B1C33]">{entry.actorName}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{entry.actorDepartment}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs font-semibold shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded border ${oldStyle.bgClass} ${oldStyle.textClass} ${oldStyle.borderClass}`}
                        >
                          {oldStyle.label}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" />
                        <span
                          className={`px-2.5 py-1 rounded border ${newStyle.bgClass} ${newStyle.textClass} ${newStyle.borderClass}`}
                        >
                          {newStyle.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: Owner-only Staff Management Audit Log */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          {auditError && (
            <div role="alert" className="p-3.5 rounded-md bg-[#FEF2F2] border border-[#FCA5A5] text-sm text-[#991B1B]">
              {auditError}
            </div>
          )}

          <section className="bg-white border border-[#DCD2C0] rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#ECE6DA] flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B1C33] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#9A7835]" />
                Staff Account Management Log
              </h2>
              <button
                type="button"
                onClick={loadAuditLog}
                disabled={auditLoading}
                className="min-h-[36px] px-3 py-1.5 rounded border border-[#CBD5E1] text-xs font-semibold"
              >
                Refresh
              </button>
            </div>

            {auditLoading ? (
              <div className="p-6 text-center text-sm text-[#475569]">Loading audit log...</div>
            ) : auditEntries.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#475569]">
                No account management events recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-[#ECE6DA]">
                {auditEntries.map((entry) => (
                  <div key={entry.logId} className="p-4 sm:px-5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0B1C33] uppercase tracking-wide">
                        {entry.action.replace(/_/g, ' ')}
                      </span>
                      <span className="font-mono-tabular text-xs text-[#64748B]">
                        {formatLagosDateTime(entry.createdAt)}
                      </span>
                    </div>
                    <div className="text-sm text-[#0B1C33]">
                      <span className="font-semibold">{entry.targetName}</span>{' '}
                      <span className="font-mono-tabular text-xs text-[#475569]">
                        ({entry.targetEmail})
                      </span>
                    </div>
                    <div className="text-xs text-[#475569]">
                      {entry.details} · Performed by {entry.actorName}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
