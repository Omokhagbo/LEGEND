import 'dotenv/config';
import crypto from 'node:crypto';
import type { AdminAuditLogEntry, StaffMemberRecord } from '../shared/hotel.ts';
import { getAdminAuth, getAdminDb, seedMissingRoomsOnce } from '../server/firebaseAdmin.ts';

function readFlag(name: string): string | undefined {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : undefined;
}

async function main() {
  const ownerUid = readFlag('uid') ?? process.env.OWNER_UID?.trim();
  const ownerEmail = (readFlag('email') ?? process.env.OWNER_EMAIL?.trim())?.toLowerCase();
  const ownerName = readFlag('name') ?? process.env.OWNER_NAME?.trim() ?? 'Hotel Owner';
  const initialPassword = readFlag('password');

  if (!ownerUid) {
    console.error('ERROR: OWNER_UID is required. Pass --uid=<firebase_auth_uid> or set OWNER_UID in server env.');
    process.exit(1);
  }
  if (!ownerEmail) {
    console.error('ERROR: OWNER_EMAIL is required. Pass --email=<owner_work_email> or set OWNER_EMAIL in server env.');
    process.exit(1);
  }

  const adminAuth = getAdminAuth();
  const adminDb = getAdminDb();

  // Prevent creating a second owner account
  const existingOwners = await adminDb.collection('staff').where('department', '==', 'owner').get();
  const conflictingOwner = existingOwners.docs.find((doc) => doc.id !== ownerUid);
  if (conflictingOwner) {
    console.error(
      `ERROR: An owner account is already bound to UID ${conflictingOwner.id}. Refusing to create a second administrator.`
    );
    process.exit(1);
  }

  // Ensure Firebase Auth user exists with the exact fixed OWNER_UID
  let createdAuthUser = false;
  try {
    await adminAuth.getUser(ownerUid);
    await adminAuth.updateUser(ownerUid, {
      email: ownerEmail,
      displayName: ownerName,
      emailVerified: true,
      disabled: false,
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code !== 'auth/user-not-found') {
      throw err;
    }
    await adminAuth.createUser({
      uid: ownerUid,
      email: ownerEmail,
      displayName: ownerName,
      emailVerified: true,
      disabled: false,
      ...(initialPassword ? { password: initialPassword } : {}),
    });
    createdAuthUser = true;
  }

  const nowIso = new Date().toISOString();
  const ownerRef = adminDb.collection('staff').doc(ownerUid);
  const existingOwnerDoc = await ownerRef.get();

  const ownerProfile: StaffMemberRecord = {
    uid: ownerUid,
    fullName: ownerName,
    email: ownerEmail,
    department: 'owner',
    active: true,
    createdAt: existingOwnerDoc.exists ? (existingOwnerDoc.data() as StaffMemberRecord).createdAt : nowIso,
    updatedAt: nowIso,
    createdByUid: ownerUid,
  };

  const logId = crypto.randomUUID().replace(/-/g, '');
  const auditEntry: AdminAuditLogEntry = {
    logId,
    action: 'owner_setup',
    targetUid: ownerUid,
    targetEmail: ownerEmail,
    targetName: ownerName,
    actorUid: ownerUid,
    actorName: ownerName,
    details: 'One-time trusted server setup bound sole owner UID and verified room seed.',
    createdAt: nowIso,
  };

  const batch = adminDb.batch();
  batch.set(ownerRef, ownerProfile);
  batch.set(adminDb.collection('adminAuditLog').doc(logId), auditEntry);
  await batch.commit();

  const seedResult = await seedMissingRoomsOnce(adminDb);

  console.log('Owner setup complete:');
  console.log(`  UID:        ${ownerUid}`);
  console.log(`  Email:      ${ownerEmail}`);
  console.log(`  Name:       ${ownerName}`);
  console.log(`  Rooms:      ${seedResult.total} total (${seedResult.seeded} newly seeded)`);

  if (createdAuthUser && !initialPassword) {
    try {
      const link = await adminAuth.generatePasswordResetLink(ownerEmail);
      console.log(`  Password setup link (expires automatically): ${link}`);
    } catch {
      console.log('  Note: Set the owner password via Firebase Console or password reset link.');
    }
  }
}

main().catch((err) => {
  console.error('Owner setup failed:', err);
  process.exit(1);
});
