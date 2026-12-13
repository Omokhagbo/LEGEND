import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { createInitialRoomRecord, ROOM_DEFINITIONS } from '../shared/hotel.ts';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

let cachedConfig: FirebaseAppletConfig | null = null;

export function getFirebaseAppletConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseAppletConfig;
  if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
    throw new Error('firebase-applet-config.json is missing a provisioned projectId.');
  }
  cachedConfig = parsed;
  return parsed;
}

export function getConfiguredOwnerUid(): string | undefined {
  const uid = process.env.OWNER_UID?.trim();
  return uid && uid.length > 0 ? uid : undefined;
}

function getAdminApp() {
  const config = getFirebaseAppletConfig();
  return getApps().length ? getApp() : initializeApp({ projectId: config.projectId });
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminDb(): Firestore {
  const config = getFirebaseAppletConfig();
  const app = getAdminApp();
  const databaseId = config.firestoreDatabaseId?.trim();
  if (databaseId && databaseId !== '(default)') {
    return getFirestore(app, databaseId);
  }
  return getFirestore(app);
}

export async function seedMissingRoomsOnce(db: Firestore): Promise<{ seeded: number; total: number }> {
  const roomsCol = db.collection('rooms');
  const existingSnapshot = await roomsCol.get();
  const existingIds = new Set(existingSnapshot.docs.map((doc) => doc.id));

  const missingDefs = ROOM_DEFINITIONS.filter((def) => !existingIds.has(def.roomId));
  if (missingDefs.length === 0) {
    return { seeded: 0, total: existingIds.size };
  }

  const batch = db.batch();
  for (const def of missingDefs) {
    const docRef = roomsCol.doc(def.roomId);
    batch.create(docRef, createInitialRoomRecord(def));
  }
  await batch.commit();

  return { seeded: missingDefs.length, total: existingIds.size + missingDefs.length };
}
