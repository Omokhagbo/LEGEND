import { useEffect, useRef } from 'react';
import { LogOut, WifiOff } from 'lucide-react';
import { formatDepartmentLabel, type StaffMemberRecord } from '../../shared/hotel.ts';

export type AppView = 'board' | 'owner';

interface HeaderProps {
  currentUser: StaffMemberRecord;
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  onSignOut: () => void;
  isOffline: boolean;
}

export function Header({
  currentUser,
  activeView,
  onChangeView,
  onSignOut,
  isOffline,
}: HeaderProps) {
  const isOwner = currentUser.department === 'owner';
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    function updateHeight() {
      if (!wrapperRef.current) return;
      const height = Math.ceil(wrapperRef.current.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--app-header-height', `${height}px`);
    }

    updateHeight();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateHeight);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, [isOffline, isOwner]);

  return (
    <div ref={wrapperRef} className="sticky top-0 z-30">
      <header className="bg-[#0B1C33] text-[#FAF7F0] border-b-2 border-[#B8924A]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6 min-w-0">
            <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#FAF7F0] whitespace-nowrap shrink-0">
              LEGEND HOTEL | P Rooms
            </span>

            {isOwner && (
              <nav aria-label="Workspace navigation" className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => onChangeView('board')}
                  className={`min-h-[36px] px-2 py-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    activeView === 'board'
                      ? 'border-[#D8B979] text-[#FAF7F0]'
                      : 'border-transparent text-[#CBD5E1] hover:text-[#FAF7F0]'
                  }`}
                >
                  Room Board
                </button>
                <button
                  type="button"
                  onClick={() => onChangeView('owner')}
                  className={`min-h-[36px] px-2 py-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    activeView === 'owner'
                      ? 'border-[#D8B979] text-[#FAF7F0]'
                      : 'border-transparent text-[#CBD5E1] hover:text-[#FAF7F0]'
                  }`}
                >
                  Staff & Audit
                </button>
              </nav>
            )}
          </div>

          <div className="flex items-center gap-4 ml-auto shrink-0">
            <div className="text-right min-w-0">
              <div className="text-sm font-medium text-[#FAF7F0] truncate max-w-[180px] sm:max-w-[260px]">
                {currentUser.fullName}
              </div>
              <div className="text-xs text-[#D8B979] whitespace-nowrap">
                {formatDepartmentLabel(currentUser.department)}
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] px-3.5 py-2 rounded-md border border-[#334A6E] bg-[#13294B] text-xs font-semibold text-[#FAF7F0] hover:bg-[#1B3863] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8B979]"
            >
              <LogOut className="w-3.5 h-3.5 text-[#D8B979]" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {isOffline && (
        <div
          role="status"
          className="bg-[#991B1B] text-white px-4 py-2.5 text-xs sm:text-sm font-medium border-b border-[#7F1D1D]"
        >
          <div className="max-w-7xl mx-auto flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              You are offline. Live updates are paused and room status edits are disabled until connection returns.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
