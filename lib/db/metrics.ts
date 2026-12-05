import "server-only";

/**
 * Debug counters for Firestore usage. Process-wide (globalThis) so scripts,
 * tests and the emulator-only debug endpoint can read them. They never affect
 * behaviour; they only count.
 */
export interface DbMetrics {
  reads: number;
  writes: number;
  /** Transactions started (one per runTransaction call). */
  transactions: number;
  /** Transaction callback executions; attempts - transactions = retries. */
  txAttempts: number;
  /** Transactions that finally failed for a database reason (contention, abort, timeout). */
  txFailures: number;
}

const globalForMetrics = globalThis as unknown as {
  __bpDbMetrics?: DbMetrics;
};

function emptyMetrics(): DbMetrics {
  return { reads: 0, writes: 0, transactions: 0, txAttempts: 0, txFailures: 0 };
}

function getStore(): DbMetrics {
  if (!globalForMetrics.__bpDbMetrics) {
    globalForMetrics.__bpDbMetrics = emptyMetrics();
  }
  return globalForMetrics.__bpDbMetrics;
}

export function recordRead(count = 1): void {
  getStore().reads += count;
}

export function recordWrite(count = 1): void {
  getStore().writes += count;
}

export function recordTransactionStart(): void {
  getStore().transactions += 1;
}

export function recordTransactionAttempt(): void {
  getStore().txAttempts += 1;
}

export function recordTransactionFailure(): void {
  getStore().txFailures += 1;
}

export function getDbMetrics(): DbMetrics {
  return { ...getStore() };
}

export function resetDbMetrics(): void {
  Object.assign(getStore(), emptyMetrics());
}
