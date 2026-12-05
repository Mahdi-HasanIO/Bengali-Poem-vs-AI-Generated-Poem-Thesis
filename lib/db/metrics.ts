import "server-only";

export interface DbMetrics {
  reads: number;
  writes: number;
}

const globalForMetrics = globalThis as unknown as {
  __bpDbMetrics?: DbMetrics;
};

function getStore(): DbMetrics {
  if (!globalForMetrics.__bpDbMetrics) {
    globalForMetrics.__bpDbMetrics = { reads: 0, writes: 0 };
  }
  return globalForMetrics.__bpDbMetrics;
}

export function recordRead(count = 1): void {
  getStore().reads += count;
}

export function recordWrite(count = 1): void {
  getStore().writes += count;
}

export function getDbMetrics(): DbMetrics {
  const store = getStore();
  return { reads: store.reads, writes: store.writes };
}

export function resetDbMetrics(): void {
  const store = getStore();
  store.reads = 0;
  store.writes = 0;
}
