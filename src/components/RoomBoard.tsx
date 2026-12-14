import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  History,
  Loader2,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  canEditField,
  computeRoomTotals,
  filterRooms,
  FLOORS,
  FRONT_OFFICE_STATUSES,
  HOUSEKEEPING_STATUSES,
  type FloorName,
  type FrontOfficeStatus,
  type HousekeepingStatus,
  type RoomField,
  type RoomFilterState,
  type RoomRecord,
  type StaffMemberRecord,
} from '../../shared/hotel.ts';
import { RoomConflictError, updateRoomStatusTx } from '../lib/firebaseService';
import { getStatusStyle } from './statusStyles';

interface RoomBoardProps {
  rooms: RoomRecord[];
  actor: StaffMemberRecord;
  isOffline: boolean;
  loading: boolean;
  onOpenHistory: (roomId: string) => void;
  onRoomUpdatedLocally: (room: RoomRecord) => void;
}

interface CellUiState {
  saving: boolean;
  savedAt: number | null;
  error: string | null;
  conflict: boolean;
  lastAttemptedValue: string | null;
}

function makeCellKey(surface: 'desktop' | 'mobile', roomId: string, field: RoomField): string {
  return `${surface}:${roomId}:${field}`;
}

function createMutationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `m_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

interface StatusCellProps {
  room: RoomRecord;
  field: RoomField;
  editable: boolean;
  isOffline: boolean;
  isOpen: boolean;
  cellState: CellUiState | undefined;
  onToggleOpen: () => void;
  onClose: () => void;
  onSelectValue: (newValue: string) => void;
  onRetry: () => void;
}

function StatusCell({
  room,
  field,
  editable,
  isOffline,
  isOpen,
  cellState,
  onToggleOpen,
  onClose,
  onSelectValue,
  onRetry,
}: StatusCellProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [openUpward, setOpenUpward] = useState(false);
  const currentValue = field === 'housekeeping' ? room.housekeeping : room.frontOffice;
  const options: readonly string[] =
    field === 'housekeeping' ? HOUSEKEEPING_STATUSES : FRONT_OFFICE_STATUSES;
  const visual = getStatusStyle(currentValue);
  const showSaved =
    cellState?.savedAt !== null &&
    cellState?.savedAt !== undefined &&
    Date.now() - cellState.savedAt < 2500;

  useEffect(() => {
    if (!isOpen) return;
    if (containerRef.current && typeof window !== 'undefined') {
      const rect = containerRef.current.getBoundingClientRect();
      const estimatedMenuHeight = options.length * 48 + 20;
      setOpenUpward(rect.bottom + estimatedMenuHeight > window.innerHeight - 16);
    }

    function handleOutsideClick(event: MouseEvent) {
      if (!containerRef.current) return;
      if (containerRef.current.getClientRects().length === 0) return;
      if (!containerRef.current.contains(event.target as Node)) {
        onClose();
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose, options.length]);

  const fieldLabel = field === 'housekeeping' ? 'Housekeeping' : 'Front Office';

  return (
    <div ref={containerRef} className="relative">
      {editable ? (
        <button
          type="button"
          disabled={isOffline || cellState?.saving}
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          aria-label={`${room.roomId} ${fieldLabel}: ${currentValue ?? 'Unset'}. Tap to change.`}
          className={`w-full min-h-[44px] px-3 py-2 rounded-md border text-left text-sm font-semibold flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8924A] disabled:opacity-60 disabled:cursor-not-allowed ${visual.bgClass} ${visual.textClass} ${visual.borderClass} hover:brightness-95`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${visual.dotClass}`} aria-hidden="true" />
            <span className="truncate">{visual.label}</span>
          </span>

          <span className="flex items-center gap-1 shrink-0">
            {cellState?.saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : showSaved ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#166534]">
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
            ) : (
              <ChevronDown className="w-4 h-4 opacity-75" />
            )}
          </span>
        </button>
      ) : (
        <div
          aria-label={`${room.roomId} ${fieldLabel}: ${currentValue ?? 'Unset'} (read-only)`}
          className={`w-full min-h-[44px] px-3 py-2 rounded-md border text-sm font-semibold flex items-center gap-2 ${visual.bgClass} ${visual.textClass} ${visual.borderClass}`}
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${visual.dotClass}`} aria-hidden="true" />
          <span>{visual.label}</span>
        </div>
      )}

      {isOpen && editable && !isOffline && (
        <div
          role="listbox"
          aria-label={`Select ${fieldLabel} status for ${room.roomId}`}
          className={`md:absolute md:left-0 z-20 w-full md:min-w-[200px] bg-white border border-[#0B1C33] rounded-md shadow-lg p-1.5 space-y-1 ${
            openUpward
              ? 'mt-1.5 md:mt-0 md:bottom-full md:mb-1.5'
              : 'mt-1.5 md:top-full'
          }`}
        >
          {options.map((option) => {
            const optionVisual = getStatusStyle(option);
            const isSelected = currentValue === option;
            return (
              <button
                key={option}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => onSelectValue(option)}
                className={`w-full min-h-[44px] px-3 py-2 rounded text-left text-sm font-semibold flex items-center justify-between gap-2 transition-colors ${
                  isSelected
                    ? `${optionVisual.bgClass} ${optionVisual.textClass} ring-1 ring-inset ring-current`
                    : 'text-[#0B1C33] hover:bg-[#FAF7F0]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${optionVisual.dotClass}`} />
                  <span>{option}</span>
                </span>
                {isSelected && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      {cellState?.error && (
        <div
          role="alert"
          className={`mt-1.5 p-2 rounded border text-xs flex flex-col gap-1.5 ${
            cellState.conflict
              ? 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
              : 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
          }`}
        >
          <div className="flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{cellState.error}</span>
          </div>
          {!cellState.conflict && cellState.lastAttemptedValue && !isOffline && (
            <button
              type="button"
              onClick={onRetry}
              className="self-start inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-current text-xs font-semibold hover:bg-[#FEF2F2]"
            >
              <RotateCcw className="w-3 h-3" />
              Retry
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const INITIAL_FILTERS: RoomFilterState = {
  search: '',
  floors: [],
  housekeeping: [],
  frontOffice: [],
};

export function RoomBoard({
  rooms,
  actor,
  isOffline,
  loading,
  onOpenHistory,
  onRoomUpdatedLocally,
}: RoomBoardProps) {
  const [filters, setFilters] = useState<RoomFilterState>(INITIAL_FILTERS);
  const [openCellKey, setOpenCellKey] = useState<string | null>(null);
  const [cellStates, setCellStates] = useState<Record<string, CellUiState>>({});
  const [, setSavedTick] = useState(0);
  const closeDropdown = useCallback(() => setOpenCellKey(null), []);

  // Clear temporary "Saved" indicators cleanly
  useEffect(() => {
    const hasRecentSave = Object.values(cellStates).some(
      (s) => s.savedAt !== null && Date.now() - s.savedAt < 2600
    );
    if (!hasRecentSave) return;
    const timer = window.setTimeout(() => {
      setSavedTick((t) => t + 1);
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [cellStates]);

  const totals = useMemo(() => computeRoomTotals(rooms), [rooms]);
  const filteredRooms = useMemo(() => filterRooms(rooms, filters), [rooms, filters]);

  const hasActiveFilters =
    filters.search.trim().length > 0 ||
    filters.floors.length > 0 ||
    filters.housekeeping.length > 0 ||
    filters.frontOffice.length > 0;

  function toggleFloor(floor: FloorName) {
    setFilters((prev) => ({
      ...prev,
      floors: prev.floors.includes(floor)
        ? prev.floors.filter((f) => f !== floor)
        : [...prev.floors, floor],
    }));
  }

  function toggleHousekeeping(status: HousekeepingStatus) {
    setFilters((prev) => ({
      ...prev,
      housekeeping: prev.housekeeping.includes(status)
        ? prev.housekeeping.filter((s) => s !== status)
        : [...prev.housekeeping, status],
    }));
  }

  function toggleFrontOffice(status: FrontOfficeStatus) {
    setFilters((prev) => ({
      ...prev,
      frontOffice: prev.frontOffice.includes(status)
        ? prev.frontOffice.filter((s) => s !== status)
        : [...prev.frontOffice, status],
    }));
  }

  async function commitStatusChange(
    room: RoomRecord,
    field: RoomField,
    newValue: string,
    reuseMutationId?: string
  ) {
    const key = `${room.roomId}:${field}`;
    setOpenCellKey(null);

    const currentVal = field === 'housekeeping' ? room.housekeeping : room.frontOffice;
    if (currentVal === newValue) {
      setCellStates((prev) => ({
        ...prev,
        [key]: {
          saving: false,
          savedAt: null,
          error: null,
          conflict: false,
          lastAttemptedValue: null,
        },
      }));
      return;
    }

    if (isOffline) {
      setCellStates((prev) => ({
        ...prev,
        [key]: {
          saving: false,
          savedAt: null,
          error: 'Offline — reconnect to save changes.',
          conflict: false,
          lastAttemptedValue: newValue,
        },
      }));
      return;
    }

    const expectedVersion =
      field === 'housekeeping' ? room.housekeepingVersion : room.frontOfficeVersion;
    const mutationId = reuseMutationId ?? createMutationId();

    setCellStates((prev) => ({
      ...prev,
      [key]: {
        saving: true,
        savedAt: null,
        error: null,
        conflict: false,
        lastAttemptedValue: newValue,
      },
    }));

    try {
      const result = await updateRoomStatusTx({
        roomId: room.roomId,
        field,
        newValue,
        expectedVersion,
        mutationId,
        actor,
      });

      onRoomUpdatedLocally(result.room);
      setCellStates((prev) => ({
        ...prev,
        [key]: {
          saving: false,
          savedAt: result.noop ? null : Date.now(),
          error: null,
          conflict: false,
          lastAttemptedValue: null,
        },
      }));
    } catch (err: unknown) {
      if (err instanceof RoomConflictError) {
        onRoomUpdatedLocally(err.latestRoom);
        setCellStates((prev) => ({
          ...prev,
          [key]: {
            saving: false,
            savedAt: null,
            error: err.message,
            conflict: true,
            lastAttemptedValue: null,
          },
        }));
        return;
      }

      const message =
        err instanceof Error ? err.message : 'Could not save room status. Please retry.';
      setCellStates((prev) => ({
        ...prev,
        [key]: {
          saving: false,
          savedAt: null,
          error: message,
          conflict: false,
          lastAttemptedValue: newValue,
        },
      }));
    }
  }

  const canEditHk = canEditField(actor.department, 'housekeeping');
  const canEditFo = canEditField(actor.department, 'frontOffice');

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-20 space-y-5">
      {/* Totals Strip */}
      <section aria-label="Room status totals" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <div className="bg-white border border-[#DCD2C0] rounded-lg p-4">
          <div className="text-xs font-medium text-[#475569]">Total rooms</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-[#0B1C33] tabular-nums">
            {totals.total}
          </div>
        </div>

        <div className="bg-white border border-[#DCD2C0] rounded-lg p-4">
          <div className="text-xs font-medium text-[#5B21B6]">Occupied</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-[#5B21B6] tabular-nums">
            {totals.occupied}
          </div>
        </div>

        <div className="bg-white border border-[#DCD2C0] rounded-lg p-4">
          <div className="text-xs font-medium text-[#115E59]">Vacant</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-[#115E59] tabular-nums">
            {totals.vacant}
          </div>
        </div>

        <div className="bg-white border border-[#DCD2C0] rounded-lg p-4">
          <div className="text-xs font-medium text-[#166534]">Vacant + Inspected</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-[#166534] tabular-nums">
            {totals.vacantAndInspected}
          </div>
        </div>

        <div className="bg-white border border-[#DCD2C0] rounded-lg p-4">
          <div className="text-xs font-medium text-[#991B1B]">Vacant Dirty</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-[#991B1B] tabular-nums">
            {totals.vacantDirty}
          </div>
        </div>

        <div className="bg-white border border-[#DCD2C0] rounded-lg p-4">
          <div className="text-xs font-medium text-[#1E40AF]">Vacant Clean</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-[#1E40AF] tabular-nums">
            {totals.vacantClean}
          </div>
        </div>
      </section>

      {/* Filters & Search */}
      <section
        aria-label="Room board filters"
        className="bg-white border border-[#DCD2C0] rounded-lg p-4 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={filters.search}
              onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
              placeholder="Search room ID (e.g. P037)"
              aria-label="Search room ID"
              className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-[#FAF7F0] border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#B8924A] focus:bg-white"
            />
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-4">
            <span className="text-sm font-medium text-[#334155] tabular-nums">
              Showing {filteredRooms.length} of {rooms.length} rooms
            </span>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => setFilters(INITIAL_FILTERS)}
                className="min-h-[40px] px-3 py-1.5 rounded-md border border-[#CBD5E1] bg-white text-xs font-semibold text-[#0B1C33] hover:bg-[#FAF7F0] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                Clear filters
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-3 border-t border-[#ECE6DA]">
          {/* Floor Checkboxes */}
          <div>
            <div className="text-xs font-semibold text-[#0B1C33] mb-2">Floor</div>
            <div className="flex flex-wrap gap-2">
              {FLOORS.map((floor) => {
                const checked = filters.floors.includes(floor);
                return (
                  <label
                    key={floor}
                    className={`min-h-[38px] px-3 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-2 cursor-pointer select-none transition-colors ${
                      checked
                        ? 'bg-[#0B1C33] text-[#FAF7F0] border-[#0B1C33]'
                        : 'bg-[#FAF7F0] text-[#0B1C33] border-[#D8CFC0] hover:bg-[#F2ECE0]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFloor(floor)}
                      className="sr-only"
                    />
                    <span
                      className={`w-3.5 h-3.5 rounded-sm border flex items-center justify-center ${
                        checked ? 'bg-[#B8924A] border-[#B8924A] text-white' : 'bg-white border-[#94A3B8]'
                      }`}
                    >
                      {checked && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span>{floor}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Housekeeping Checkboxes */}
          <div>
            <div className="text-xs font-semibold text-[#0B1C33] mb-2">Housekeeping</div>
            <div className="flex flex-wrap gap-2">
              {HOUSEKEEPING_STATUSES.map((status) => {
                const checked = filters.housekeeping.includes(status);
                const visual = getStatusStyle(status);
                return (
                  <label
                    key={status}
                    className={`min-h-[38px] px-3 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-2 cursor-pointer select-none transition-colors ${
                      checked
                        ? `${visual.bgClass} ${visual.textClass} border-current ring-1 ring-current`
                        : 'bg-[#FAF7F0] text-[#0B1C33] border-[#D8CFC0] hover:bg-[#F2ECE0]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleHousekeeping(status)}
                      className="sr-only"
                    />
                    <span className={`w-2 h-2 rounded-full ${visual.dotClass}`} aria-hidden="true" />
                    <span>{status}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Front Office Checkboxes */}
          <div>
            <div className="text-xs font-semibold text-[#0B1C33] mb-2">Front Office</div>
            <div className="flex flex-wrap gap-2">
              {FRONT_OFFICE_STATUSES.map((status) => {
                const checked = filters.frontOffice.includes(status);
                const visual = getStatusStyle(status);
                return (
                  <label
                    key={status}
                    className={`min-h-[38px] px-3 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-2 cursor-pointer select-none transition-colors ${
                      checked
                        ? `${visual.bgClass} ${visual.textClass} border-current ring-1 ring-current`
                        : 'bg-[#FAF7F0] text-[#0B1C33] border-[#D8CFC0] hover:bg-[#F2ECE0]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFrontOffice(status)}
                      className="sr-only"
                    />
                    <span className={`w-2 h-2 rounded-full ${visual.dotClass}`} aria-hidden="true" />
                    <span>{status}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Live Room Table (Desktop) & Stacked Mobile List */}
      <section aria-label="Live room board" className="bg-white border border-[#DCD2C0] rounded-lg">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#475569]">
            Loading room board...
          </div>
        ) : rooms.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-base font-semibold text-[#0B1C33]">No rooms have been seeded yet.</p>
            <p className="text-sm text-[#475569]">
              {actor.department === 'owner'
                ? 'Open Staff & Audit to seed the 31 P Rooms.'
                : 'Contact the Admin to complete initial room seeding.'}
            </p>
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-base font-semibold text-[#0B1C33]">No rooms match your active filters.</p>
            <button
              type="button"
              onClick={() => setFilters(INITIAL_FILTERS)}
              className="min-h-[40px] px-4 py-2 rounded-md bg-[#0B1C33] text-[#FAF7F0] text-sm font-medium hover:bg-[#162D4C]"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table (md and up) */}
            <div className="hidden md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className="sticky top-[var(--app-header-height,66px)] z-10 bg-[#0B1C33] text-[#FAF7F0] py-3.5 px-4 text-xs font-semibold tracking-wide w-[120px] rounded-tl-lg"
                    >
                      Room
                    </th>
                    <th
                      scope="col"
                      className="sticky top-[var(--app-header-height,66px)] z-10 bg-[#0B1C33] text-[#FAF7F0] py-3.5 px-4 text-xs font-semibold tracking-wide w-[140px]"
                    >
                      Floor
                    </th>
                    <th
                      scope="col"
                      className="sticky top-[var(--app-header-height,66px)] z-10 bg-[#0B1C33] text-[#FAF7F0] py-3.5 px-4 text-xs font-semibold tracking-wide"
                    >
                      Housekeeping
                    </th>
                    <th
                      scope="col"
                      className="sticky top-[var(--app-header-height,66px)] z-10 bg-[#0B1C33] text-[#FAF7F0] py-3.5 px-4 text-xs font-semibold tracking-wide"
                    >
                      Front Office
                    </th>
                    <th
                      scope="col"
                      className="sticky top-[var(--app-header-height,66px)] z-10 bg-[#0B1C33] text-[#FAF7F0] py-3.5 px-4 text-xs font-semibold tracking-wide text-right w-[120px] rounded-tr-lg"
                    >
                      History
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE6DA]">
                  {filteredRooms.map((room) => {
                    const hkStateKey = `${room.roomId}:housekeeping`;
                    const foStateKey = `${room.roomId}:frontOffice`;
                    const hkMenuKey = makeCellKey('desktop', room.roomId, 'housekeeping');
                    const foMenuKey = makeCellKey('desktop', room.roomId, 'frontOffice');
                    return (
                      <tr key={room.roomId} className="hover:bg-[#FAF7F0]/70 transition-colors">
                        <td className="py-3 px-4 align-top">
                          <span className="font-mono-tabular text-base font-bold text-[#0B1C33]">
                            {room.roomId}
                          </span>
                        </td>
                        <td className="py-3 px-4 align-top text-sm font-medium text-[#334155]">
                          {room.floor}
                        </td>
                        <td className="py-2.5 px-4 align-top">
                          <StatusCell
                            room={room}
                            field="housekeeping"
                            editable={canEditHk}
                            isOffline={isOffline}
                            isOpen={openCellKey === hkMenuKey}
                            cellState={cellStates[hkStateKey]}
                            onToggleOpen={() =>
                              setOpenCellKey((prev) => (prev === hkMenuKey ? null : hkMenuKey))
                            }
                            onClose={closeDropdown}
                            onSelectValue={(val) => commitStatusChange(room, 'housekeeping', val)}
                            onRetry={() => {
                              const retryVal = cellStates[hkStateKey]?.lastAttemptedValue;
                              if (retryVal) commitStatusChange(room, 'housekeeping', retryVal);
                            }}
                          />
                        </td>
                        <td className="py-2.5 px-4 align-top">
                          <StatusCell
                            room={room}
                            field="frontOffice"
                            editable={canEditFo}
                            isOffline={isOffline}
                            isOpen={openCellKey === foMenuKey}
                            cellState={cellStates[foStateKey]}
                            onToggleOpen={() =>
                              setOpenCellKey((prev) => (prev === foMenuKey ? null : foMenuKey))
                            }
                            onClose={closeDropdown}
                            onSelectValue={(val) => commitStatusChange(room, 'frontOffice', val)}
                            onRetry={() => {
                              const retryVal = cellStates[foStateKey]?.lastAttemptedValue;
                              if (retryVal) commitStatusChange(room, 'frontOffice', retryVal);
                            }}
                          />
                        </td>
                        <td className="py-2.5 px-4 align-top text-right">
                          <button
                            type="button"
                            onClick={() => onOpenHistory(room.roomId)}
                            className="min-h-[44px] px-3 py-2 rounded-md border border-[#D8CFC0] bg-white text-xs font-semibold text-[#0B1C33] hover:bg-[#FAF7F0] inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <History className="w-3.5 h-3.5 text-[#9A7835]" />
                            History
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Rows (below md) - zero horizontal scrolling */}
            <div className="md:hidden divide-y divide-[#DCD2C0] rounded-lg overflow-hidden">
              {filteredRooms.map((room) => {
                const hkStateKey = `${room.roomId}:housekeeping`;
                const foStateKey = `${room.roomId}:frontOffice`;
                const hkMenuKey = makeCellKey('mobile', room.roomId, 'housekeeping');
                const foMenuKey = makeCellKey('mobile', room.roomId, 'frontOffice');
                return (
                  <div key={room.roomId} className="p-4 space-y-3 bg-white">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono-tabular text-lg font-bold text-[#0B1C33]">
                          {room.roomId}
                        </span>
                        <span className="text-xs font-medium text-[#475569]">
                          {room.floor} floor
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenHistory(room.roomId)}
                        className="min-h-[40px] px-3 py-1.5 rounded-md border border-[#D8CFC0] bg-[#FAF7F0] text-xs font-semibold text-[#0B1C33] hover:bg-[#F2ECE0] inline-flex items-center gap-1.5"
                      >
                        <History className="w-3.5 h-3.5 text-[#9A7835]" />
                        History
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3">
                      <div>
                        <div className="text-xs font-semibold text-[#475569] mb-1">
                          Housekeeping
                        </div>
                        <StatusCell
                          room={room}
                          field="housekeeping"
                          editable={canEditHk}
                          isOffline={isOffline}
                          isOpen={openCellKey === hkMenuKey}
                          cellState={cellStates[hkStateKey]}
                          onToggleOpen={() =>
                            setOpenCellKey((prev) => (prev === hkMenuKey ? null : hkMenuKey))
                          }
                          onClose={closeDropdown}
                          onSelectValue={(val) => commitStatusChange(room, 'housekeeping', val)}
                          onRetry={() => {
                            const retryVal = cellStates[hkStateKey]?.lastAttemptedValue;
                            if (retryVal) commitStatusChange(room, 'housekeeping', retryVal);
                          }}
                        />
                      </div>

                      <div>
                        <div className="text-xs font-semibold text-[#475569] mb-1">
                          Front Office
                        </div>
                        <StatusCell
                          room={room}
                          field="frontOffice"
                          editable={canEditFo}
                          isOffline={isOffline}
                          isOpen={openCellKey === foMenuKey}
                          cellState={cellStates[foStateKey]}
                          onToggleOpen={() =>
                            setOpenCellKey((prev) => (prev === foMenuKey ? null : foMenuKey))
                          }
                          onClose={closeDropdown}
                          onSelectValue={(val) => commitStatusChange(room, 'frontOffice', val)}
                          onRetry={() => {
                            const retryVal = cellStates[foStateKey]?.lastAttemptedValue;
                            if (retryVal) commitStatusChange(room, 'frontOffice', retryVal);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
