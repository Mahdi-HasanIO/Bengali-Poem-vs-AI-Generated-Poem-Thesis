import "server-only";
import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp, type Firestore } from "firebase-admin/firestore";

const globalForFirebase = globalThis as unknown as {
  __bpAdminApp?: App;
  __bpFirestore?: Firestore;
};

export function getAdminApp(): App {
  if (globalForFirebase.__bpAdminApp) {
    return globalForFirebase.__bpAdminApp;
  }

  if (getApps().length > 0) {
    globalForFirebase.__bpAdminApp = getApp();
    return globalForFirebase.__bpAdminApp;
  }

  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (emulatorHost) {
    const projectId = process.env.FIREBASE_PROJECT_ID || "demo-bangla-poetry";
    globalForFirebase.__bpAdminApp = initializeApp({ projectId });
    return globalForFirebase.__bpAdminApp;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Missing Firebase Admin credentials (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY) and FIRESTORE_EMULATOR_HOST is not set."
    );
  }

  globalForFirebase.__bpAdminApp = initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, "\n"),
    }),
  });
  return globalForFirebase.__bpAdminApp;
}

export function getDb(): Firestore {
  if (globalForFirebase.__bpFirestore) {
    return globalForFirebase.__bpFirestore;
  }

  const db = getFirestore(getAdminApp());
  try {
    db.settings({ ignoreUndefinedProperties: true });
  } catch {
    // Ignore if settings were already applied during hot reload
  }
  globalForFirebase.__bpFirestore = db;
  return db;
}

export function timestampFromMillis(ms: number): Timestamp {
  return Timestamp.fromMillis(ms);
}

export function nowTimestamp(): Timestamp {
  return Timestamp.now();
}

export function timestampToIso(ts: Timestamp | null | undefined): string | null {
  if (!ts) return null;
  return ts.toDate().toISOString();
}
