import { useState, type FormEvent } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { auth } from '../lib/firebase';

interface SignInScreenProps {
  externalError: string | null;
  isOffline: boolean;
}

export function SignInScreen({ externalError, isOffline }: SignInScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (isOffline) {
      setError('You appear to be offline. Connect to the internet to sign in.');
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter your work email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setError('Invalid work email or password.');
      } else if (code === 'auth/user-disabled') {
        setError('This account has been disabled by the Admin.');
      } else if (code === 'auth/too-many-requests') {
        setError('Too many failed sign-in attempts. Please wait a few minutes and try again.');
      } else if (code === 'auth/operation-not-allowed') {
        setError('Email/password sign-in is not enabled in the authentication provider yet.');
      } else {
        setError('Unable to sign in. Check your credentials and network connection.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const displayedError = error ?? externalError;

  return (
    <div className="min-h-screen bg-[#FAF7F0] flex flex-col justify-between px-4 py-8 sm:px-6">
      <div className="max-w-md w-full mx-auto my-auto">
        <div className="bg-white border border-[#DCD2C0] rounded-lg overflow-hidden shadow-sm">
          <div className="bg-[#0B1C33] px-6 py-6 border-b-2 border-[#B8924A]">
            <p className="text-xs font-medium tracking-[0.18em] uppercase text-[#D8B979]">
              Internal Room Handover
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF7F0] mt-1 tracking-tight">
              LEGEND HOTEL | P Rooms
            </h1>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5" noValidate>
            <div>
              <p className="text-sm text-[#475569]">
                Sign in with your provisioned Housekeeping or Front Office account.
              </p>
            </div>

            {displayedError && (
              <div
                role="alert"
                className="p-3.5 rounded-md bg-[#FEF2F2] border border-[#FCA5A5] text-sm text-[#991B1B] break-words overflow-hidden"
                style={{ overflowWrap: 'anywhere' }}
              >
                {displayedError}
              </div>
            )}

            <div>
              <label
                htmlFor="signin-email"
                className="block text-xs font-semibold text-[#0B1C33] mb-1.5"
              >
                Work Email
              </label>
              <input
                id="signin-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@legendhotel.com"
                className="w-full min-h-[44px] px-3.5 py-2.5 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#B8924A] focus:border-[#0B1C33]"
              />
            </div>

            <div>
              <label
                htmlFor="signin-password"
                className="block text-xs font-semibold text-[#0B1C33] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="signin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0B1C33] focus:outline-none focus:ring-2 focus:ring-[#B8924A] focus:border-[#0B1C33]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#475569] hover:text-[#0B1C33] rounded"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || isOffline}
              className="w-full min-h-[48px] px-4 py-3 bg-[#0B1C33] text-[#FAF7F0] text-sm font-semibold rounded-md hover:bg-[#162D4C] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8924A]"
            >
              <Lock className="w-4 h-4 text-[#D8B979]" />
              <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
            </button>

            <div className="pt-3 border-t border-[#ECE6DA] text-xs text-[#64748B]">
              Accounts are provisioned exclusively by the Admin. Contact the Admin if you need access or a password reset link.
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
