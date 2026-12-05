export type Rng = () => number;

const BASE32_LOWER = "abcdefghijklmnopqrstuvwxyz234567";

/**
 * Deterministic 32-bit PRNG (Mulberry32) for tests and simulations.
 */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Cryptographically strong RNG backed by Web Crypto API.
 */
export function cryptoRng(): Rng {
  return () => {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0]! / 4294967296;
  };
}

/**
 * Fisher-Yates shuffle returning a new array without mutating the input.
 */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/**
 * Generate a random string of `length` characters from `alphabet`.
 */
export function randId(length: number, alphabet: string, rng: Rng): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(rng() * alphabet.length);
    out += alphabet[idx]!;
  }
  return out;
}

/**
 * Generate a rater ID matching SPEC section 7 (`R_` + 10 lowercase base32 chars).
 */
export function generateRaterId(rng: Rng = cryptoRng()): string {
  return `R_${randId(10, BASE32_LOWER, rng)}`;
}

/**
 * Generate a 32-byte random hex token for the rater session cookie.
 */
export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
