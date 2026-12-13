import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import { MailCheck, RefreshCw } from 'lucide-react';
import { sortRooms, type RoomRecord, type StaffMemberRecord } from '../shared/hotel.ts';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ForcePasswordChangeScreen } from './components/ForcePasswordChangeScreen';
import { Header, type AppView } from './components/Header';
import { OwnerConsole } from './components/OwnerConsole';
import { RoomBoard } from './components/RoomBoard';
import { RoomHistoryDrawer } from './components/RoomHistoryDrawer';
import { SignInScreen } from './components/SignInScreen';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from './lib/firebase';
import {
  bootstrapOrLoadStaffProfile,
  SOLE_OWNER_EMAIL,
  triggerVerificationEmail,
} from './lib/firebaseService';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<StaffMemberRecord | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifyingAccount, setVerifyingAccount] = useState(false);

  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('board');
  const [historyRoomId, setHistoryRoomId] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  useEffect(() => {
    function handleOnline() {
      setIsOffline(false);
    }
    function handleOffline() {
      setIsOffline(true);
    }
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    testFirestoreConnection().then((res) => {
      if (res.offline) {
        setIsOffline(true);
      }
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const resolveAccount = useCallback(async (user: User) => {
    setVerifyingAccount(true);
    setAuthError(null);
    setNeedsVerification(false);

    try {
      const outcome = await bootstrapOrLoadStaffProfile(user);
      if (outcome.status === 'ok') {
        setCurrentUser(outcome.staff);
        setNeedsVerification(false);
      } else if (outcome.status === 'needs_verification') {
        setCurrentUser(null);
        setNeedsVerification(true);
      } else if (outcome.status === 'disabled') {
        setCurrentUser(null);
        setAuthError('Your access has been disabled by the Admin.');
        await signOut(auth).catch(() => undefined);
      } else {
        setCurrentUser(null);
        setAuthError(
          `Your account (${outcome.email || 'signed-in email'}) is not provisioned for LEGEND HOTEL | P Rooms. Contact the Admin (${SOLE_OWNER_EMAIL}) to provision your work email.`
        );
        await signOut(auth).catch(() => undefined);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to verify your hotel account.';
      setAuthError(message);
      setCurrentUser(null);
      await signOut(auth).catch(() => undefined);
    } finally {
      setVerifyingAccount(false);
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setFirebaseUser(null);
        setCurrentUser(null);
        setNeedsVerification(false);
        setRooms([]);
        setActiveView('board');
        setHistoryRoomId(null);
        setAuthReady(true);
        return;
      }

      setFirebaseUser(user);
      await resolveAccount(user);
    });

    return unsubscribe;
  }, [resolveAccount]);

  // Real-time staff status watcher: immediately kick out disabled accounts
  useEffect(() => {
    if (!authReady || !firebaseUser || !currentUser) return;

    const staffPath = `staff/${firebaseUser.uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'staff', firebaseUser.uid),
      async (snapshot) => {
        if (!snapshot.exists()) {
          setAuthError('Your account record was removed. Contact the Admin.');
          setCurrentUser(null);
          await signOut(auth).catch(() => undefined);
          return;
        }
        const latest = snapshot.data() as StaffMemberRecord;
        if (!latest.active) {
          setAuthError('Your access has been disabled by the Admin.');
          setCurrentUser(null);
          await signOut(auth).catch(() => undefined);
          return;
        }
        setCurrentUser(latest);
      },
      (error) => {
        const msg = error?.message ?? '';
        if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
          setAuthError('Your access has been revoked by the Admin.');
          setCurrentUser(null);
          signOut(auth).catch(() => undefined);
          return;
        }
        handleFirestoreError(error, OperationType.GET, staffPath);
      }
    );

    return unsubscribe;
  }, [authReady, firebaseUser?.uid, currentUser?.uid]);

  // Real-time Firestore listener for all 31 P Rooms
  useEffect(() => {
    if (
      !authReady ||
      !firebaseUser ||
      !currentUser ||
      !currentUser.active ||
      currentUser.mustChangePassword
    ) {
      return;
    }

    setRoomsLoading(true);
    const roomsPath = 'rooms';
    const roomsQuery = query(collection(db, roomsPath), limit(50));
    const unsubscribe = onSnapshot(
      roomsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((docSnap) => docSnap.data() as RoomRecord);
        setRooms(sortRooms(list));
        setRoomsLoading(false);
      },
      (error) => {
        setRoomsLoading(false);
        handleFirestoreError(error, OperationType.LIST, roomsPath);
      }
    );

    return unsubscribe;
  }, [
    authReady,
    firebaseUser?.uid,
    currentUser?.uid,
    currentUser?.active,
    currentUser?.mustChangePassword,
  ]);

  async function handleSignOut() {
    setAuthError(null);
    setNeedsVerification(false);
    setVerificationNotice(null);
    await signOut(auth);
  }

  async function handleSendVerification() {
    if (!firebaseUser) return;
    setVerificationBusy(true);
    setVerificationNotice(null);
    setAuthError(null);
    try {
      await triggerVerificationEmail(firebaseUser);
      setVerificationNotice(
        `Verification link sent to ${firebaseUser.email}. Open your inbox, click the link, then click "I've verified — Continue".`
      );
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to send verification email right now.'
      );
    } finally {
      setVerificationBusy(false);
    }
  }

  async function handleCheckVerification() {
    if (!firebaseUser) return;
    setVerificationBusy(true);
    setAuthError(null);
    try {
      await firebaseUser.reload();
      await firebaseUser.getIdToken(true);
      await resolveAccount(firebaseUser);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Could not refresh verification status.'
      );
    } finally {
      setVerificationBusy(false);
    }
  }

  function handleRoomUpdatedLocally(updatedRoom: RoomRecord) {
    setRooms((prev) =>
      sortRooms(prev.map((r) => (r.roomId === updatedRoom.roomId ? updatedRoom : r)))
    );
  }

  if (!authReady || verifyingAccount) {
    return (
      <div className="min-h-screen bg-[#FAF7F0] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="font-display text-2xl font-bold text-[#0B1C33]">
            LEGEND HOTEL | P Rooms
          </div>
          <p className="text-sm text-[#475569]">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (needsVerification && firebaseUser) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-[#FAF7F0] flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-[#DCD2C0] rounded-lg overflow-hidden shadow-sm">
            <div className="bg-[#0B1C33] px-6 py-5 border-b-2 border-[#B8924A]">
              <h1 className="font-display text-2xl font-bold text-[#FAF7F0]">
                LEGEND HOTEL | P Rooms
              </h1>
              <p className="text-xs text-[#D8B979] mt-1">Email Verification Required</p>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-[#334155]">
                Signed in as <strong className="text-[#0B1C33]">{firebaseUser.email}</strong>. Verify your email address once before accessing hotel room data.
              </p>

              {authError && (
                <div role="alert" className="p-3 rounded bg-[#FEF2F2] border border-[#FCA5A5] text-xs text-[#991B1B]">
                  {authError}
                </div>
              )}

              {verificationNotice && (
                <div className="p-3 rounded bg-[#F0FDF4] border border-[#86EFAC] text-xs text-[#166534]">
                  {verificationNotice}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={verificationBusy}
                  onClick={handleSendVerification}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#0B1C33] text-[#FAF7F0] text-sm font-semibold hover:bg-[#162D4C] disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <MailCheck className="w-4 h-4 text-[#D8B979]" />
                  <span>Send Verification Email</span>
                </button>

                <button
                  type="button"
                  disabled={verificationBusy}
                  onClick={handleCheckVerification}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md border border-[#CBD5E1] bg-white text-[#0B1C33] text-sm font-semibold hover:bg-[#FAF7F0] disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <RefreshCw className={`w-4 h-4 ${verificationBusy ? 'animate-spin' : ''}`} />
                  <span>I&apos;ve Verified — Continue</span>
                </button>

                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full min-h-[40px] px-4 py-2 text-xs font-semibold text-[#475569] hover:text-[#0B1C33]"
                >
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </div>
      </ErrorBoundary>
    );
  }

  if (!currentUser) {
    return (
      <ErrorBoundary>
        <SignInScreen externalError={authError} isOffline={isOffline} />
      </ErrorBoundary>
    );
  }

  if (currentUser.mustChangePassword && firebaseUser) {
    return (
      <ErrorBoundary>
        <ForcePasswordChangeScreen
          user={firebaseUser}
          staff={currentUser}
          isOffline={isOffline}
          onCompleted={(updated) => setCurrentUser(updated)}
          onSignOut={handleSignOut}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#FAF7F0] text-[#0B1C33]">
        <Header
          currentUser={currentUser}
          activeView={activeView}
          onChangeView={setActiveView}
          onSignOut={handleSignOut}
          isOffline={isOffline}
        />

        {activeView === 'owner' && currentUser.department === 'owner' ? (
          <OwnerConsole
            roomCount={rooms.length}
            isOffline={isOffline}
            owner={currentUser}
          />
        ) : (
          <RoomBoard
            rooms={rooms}
            actor={currentUser}
            isOffline={isOffline}
            loading={roomsLoading}
            onOpenHistory={(roomId) => setHistoryRoomId(roomId)}
            onRoomUpdatedLocally={handleRoomUpdatedLocally}
          />
        )}

        <RoomHistoryDrawer
          roomId={historyRoomId}
          onClose={() => setHistoryRoomId(null)}
        />
      </div>
    </ErrorBoundary>
  );
}
