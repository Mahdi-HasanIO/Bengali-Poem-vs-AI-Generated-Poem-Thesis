import "server-only";
import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import {
  getFirestore,
  Timestamp,
  type Firestore,
  type Transaction,
  type WriteBatch,
} from "firebase-admin/firestore";
import {
  recordTransactionAttempt,
  recordTransactionFailure,
  recordTransactionStart,
} from "./metrics";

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

function isDatabaseFailure(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  // gRPC ABORTED (10), DEADLINE_EXCEEDED (4), RESOURCE_EXHAUSTED (8), UNAVAILABLE (14)
  return code === 10 || code === 4 || code === 8 || code === 14;
}

/**
 * runTransaction with debug counters (starts, attempts, final database failures).
 * Behaviour is identical to Firestore#runTransaction.
 */
export async function runCountedTransaction<T>(
  fn: (tx: Transaction) => Promise<T>
): Promise<T> {
  recordTransactionStart();
  try {
    return await getDb().runTransaction(async (tx) => {
      recordTransactionAttempt();
      return fn(tx);
    });
  } catch (err) {
    if (isDatabaseFailure(err)) recordTransactionFailure();
    throw err;
  }
}

export class ContentionError extends Error {
  constructor(label: string) {
    super(`Too many concurrent updates (${label}); gave up after retries.`);
    this.name = "ContentionError";
  }
}

function isRetryableConflict(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  // FAILED_PRECONDITION (9): a document changed since we read it (lastUpdateTime);
  // ABORTED (10): commit contention.
  return code === 9 || code === 10;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Optimistic read-compute-commit without read locks (burst-safe hot documents).
 *
 * `attempt` reads what it needs WITHOUT a transaction, decides, and either returns
 * `{ result }` (nothing to write) or `{ batch, result }` where every write that
 * depends on a value it read carries a `lastUpdateTime` precondition. The batch
 * commits atomically; if any precondition fails (someone else wrote first) the
 * whole attempt is repeated on fresh data after a jittered exponential back-off.
 * The decision is therefore always made on the exact state it is committed
 * against, which keeps rules like the pair cap exact.
 */
export async function commitOptimistic<T>(
  label: string,
  attempt: () => Promise<{ batch?: WriteBatch; result: T }>,
  options: { deadlineMs?: number; baseDelayMs?: number; maxDelayMs?: number } = {}
): Promise<T> {
  const deadline = Date.now() + (options.deadlineMs ?? 25_000);
  const base = options.baseDelayMs ?? 15;
  const maxDelay = options.maxDelayMs ?? 800;
  recordTransactionStart();
  for (let n = 0; ; n++) {
    recordTransactionAttempt();
    const { batch, result } = await attempt();
    if (!batch) return result;
    try {
      await batch.commit();
      return result;
    } catch (err) {
      if (!isRetryableConflict(err)) {
        if (isDatabaseFailure(err)) recordTransactionFailure();
        throw err;
      }
      const delay = Math.min(maxDelay, base * 2 ** Math.min(n, 6)) * (0.5 + Math.random());
      if (Date.now() + delay > deadline) {
        recordTransactionFailure();
        throw new ContentionError(label);
      }
      await sleep(delay);
    }
  }
}

export type { WriteBatch };
