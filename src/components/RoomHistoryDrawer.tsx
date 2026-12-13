import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { ArrowRight, X } from 'lucide-react';
import { formatLagosDateTime, type RoomHistoryEntry } from '../../shared/hotel.ts';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getStatusStyle } from './statusStyles';

interface RoomHistoryDrawerProps {
  roomId: string | null;
  onClose: () => void;
  previewEntries?: RoomHistoryEntry[];
}

export function RoomHistoryDrawer({ roomId, onClose, previewEntries }: RoomHistoryDrawerProps) {
  const [entries, setEntries] = useState<RoomHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!roomId) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [roomId, onClose]);

  useEffect(() => {
    if (!roomId) {
      setEntries([]);
      return;
    }

    if (previewEntries !== undefined) {
      setEntries(previewEntries.filter((e) => e.roomId === roomId));
      setLoading(false);
      return;
    }

    setLoading(true);
    const historyPath = `rooms/${roomId}/history`;
    const q = query(
      collection(db, 'rooms', roomId, 'history'),
      orderBy('createdAt', 'desc'),
      limit(150)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((docSnap) => docSnap.data() as RoomHistoryEntry);
        setEntries(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, historyPath);
      }
    );

    return unsubscribe;
  }, [roomId, previewEntries]);

  if (!roomId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0B1C33]/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-history-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#FAF7F0] h-full shadow-xl border-l border-[#DCD2C0] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0B1C33] text-[#FAF7F0] px-5 py-4 border-b-2 border-[#B8924A] flex items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#D8B979] font-medium">Room Change Log</div>
            <h2 id="room-history-title" className="font-mono-tabular text-xl font-bold mt-0.5">
              {roomId}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room history"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md border border-[#334A6E] bg-[#13294B] text-[#FAF7F0] hover:bg-[#1B3863]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {loading ? (
            <div className="p-6 text-center text-sm text-[#475569]">Loading history...</div>
          ) : entries.length === 0 ? (
            <div className="bg-white border border-[#DCD2C0] rounded-lg p-6 text-center text-sm text-[#475569]">
              No status changes have been recorded for {roomId} yet.
            </div>
          ) : (
            entries.map((entry) => {
              const oldStyle = getStatusStyle(entry.oldValue);
              const newStyle = getStatusStyle(entry.newValue);
              const fieldLabel = entry.field === 'housekeeping' ? 'Housekeeping' : 'Front Office';

              return (
                <div
                  key={entry.entryId}
                  className="bg-white border border-[#DCD2C0] rounded-lg p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0B1C33]">{fieldLabel}</span>
                    <span className="font-mono-tabular text-xs text-[#475569]">
                      {formatLagosDateTime(entry.createdAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span
                      className={`px-2.5 py-1 rounded border ${oldStyle.bgClass} ${oldStyle.textClass} ${oldStyle.borderClass}`}
                    >
                      {oldStyle.label}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                    <span
                      className={`px-2.5 py-1 rounded border ${newStyle.bgClass} ${newStyle.textClass} ${newStyle.borderClass}`}
                    >
                      {newStyle.label}
                    </span>
                  </div>

                  <div className="text-xs text-[#475569] pt-1 border-t border-[#F1ECE1]">
                    <span className="font-semibold text-[#0B1C33]">{entry.actorName}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{entry.actorDepartment}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
