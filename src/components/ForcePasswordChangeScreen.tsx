import { useState, type FormEvent } from 'react';
import { type User } from 'firebase/auth';
import { Eye, EyeOff, KeyRound, LogOut } from 'lucide-react';
import { formatDepartmentLabel, type StaffMemberRecord } from '../../shared/hotel.ts';
import { completeFirstTimePasswordChange } from '../lib/firebaseService';

interface ForcePasswordChangeScreenProps {
  user: User;
  staff: StaffMemberRecord;
  isOffline: boolean;
  onCompleted: (updatedStaff: StaffMemberRecord) => void;
  onSignOut: () => void;
}

export function ForcePasswordChangeScreen({
  user,
  staff,
  isOffline,
  onCompleted,
  onSignOut,
}: ForcePasswordChangeScreenProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (isOffline) {
      setError('You appear to be offline. Connect to the internet to update your password.');
      return;
    }

    if (!currentPassword) {
      setError('Enter your current or temporary password.');
      return;
    }

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }

    if (newPassword === currentPassword) {
      setError('Please choose a new password that is different from your current temporary password.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await completeFirstTimePasswordChange({
        user,
        newPassword,
        currentPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onCompleted(updated);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/wrong-password' ||
        code === 'auth/invalid-credential'
      ) {
        setError('The current password you entered is incorrect.');
      } else if (code === 'auth/weak-password') {
        setError('Choose a stronger password (at least 8 characters, avoiding common patterns).');
      } else if (code === 'auth/too-many-requests') {
        setError('Too many attempts. Please wait a few minutes and try again.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to update your password right now. Please try again.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF7F0] flex flex-col justify-between px-4 py-8 sm:px-6">
      <div className="max-w-md w-full mx-auto my-auto">
        <div className="bg-white border border-[#DCD2C0] rounded-lg overflow-hidden shadow-sm">
          <div className="bg-[#0B1C33] px-6 py-6 border-b-2 border-[#B8924A]">
            <p className="text-xs font-medium tracking-[0.18em] uppercase text-[#D8B979]">
              First-Time Sign-In
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF7F0] mt-1 tracking-tight">
              LEGEND HOTEL | P Rooms
            </h1>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5" noValidate>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#0B1C33]">
                Set Your Personal Password
              </h2>
              <p className="text-sm text-[#475569]">
                Welcome, <strong className="text-[#0B1C33]">{staff.fullName}</strong> (
                {formatDepartmentLabel(staff.department)}). Change your temporary password before opening the live room board.
              </p>
              <p className="font-mono-tabular text-xs text-[#64748B] break-all">
                {staff.email}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-md bg-[#FEF2F2] border border-[#FCA5A5] text-sm text-[#991B1B] break-words overflow-hidden"
                style={{ overflowWrap: 'anywhere' }}
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="current-password"
                className="block text-xs font-semibold text-[#0B1C33] mb-1.5"
              >
                Current / Temporary Password
              </label>
              <div className="relative">
                <input
                  id="current-password"
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your temporary password"
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#B8924A] focus:border-[#0B1C33]"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#475569] hover:text-[#0B1C33] rounded"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="new-password"
                className="block text-xs font-semibold text-[#0B1C33] mb-1.5"
              >
                New Password
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#B8924A] focus:border-[#0B1C33]"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((prev) => !prev)}
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#475569] hover:text-[#0B1C33] rounded"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="block text-xs font-semibold text-[#0B1C33] mb-1.5"
              >
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#B8924A] focus:border-[#0B1C33]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={showConfirm ? 'Hide confirmation password' : 'Show confirmation password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#475569] hover:text-[#0B1C33] rounded"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="submit"
                disabled={submitting || isOffline}
                className="w-full min-h-[48px] px-4 py-3 bg-[#0B1C33] text-[#FAF7F0] text-sm font-semibold rounded-md hover:bg-[#162D4C] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8924A]"
              >
                <KeyRound className="w-4 h-4 text-[#D8B979]" />
                <span>{submitting ? 'Saving password...' : 'Save Password & Continue'}</span>
              </button>

              <button
                type="button"
                onClick={onSignOut}
                disabled={submitting}
                className="w-full min-h-[40px] px-4 py-2 text-xs font-semibold text-[#475569] hover:text-[#0B1C33] inline-flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
