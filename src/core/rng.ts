/** Deterministic PRNG (mulberry32). State is a plain object so that worlds stay JSON-serialisable. */
export interface Rng { s: number }

export function createRng(seed: number): Rng {
  return { s: seed >>> 0 };
}

/** Uniform in [0, 1). */
export function next(r: Rng): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0;
  let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Uniform in [min, max). */
export function range(r: Rng, min: number, max: number): number {
  return min + (max - min) * next(r);
}

/** Integer in [0, n). */
export function int(r: Rng, n: number): number {
  return Math.floor(next(r) * n);
}

export function chance(r: Rng, p: number): boolean {
  return next(r) < p;
}
