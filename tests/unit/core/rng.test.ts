import { describe, expect, it } from 'vitest';
import { createRng, int, next, range } from '../../../src/core/rng';

describe('rng', () => {
  it('repeats for the same seed and differs between seeds', () => {
    const take = (seed: number) => { const r = createRng(seed); return Array.from({ length: 50 }, () => next(r)); };
    expect(take(7)).toEqual(take(7));
    expect(take(7)).not.toEqual(take(8));
  });

  it('is roughly uniform and honours bounds', () => {
    const r = createRng(1);
    let sum = 0;
    for (let i = 0; i < 20000; i++) {
      const v = next(r); sum += v;
      expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1);
    }
    expect(sum / 20000).toBeCloseTo(0.5, 1);
    for (let i = 0; i < 1000; i++) {
      expect(int(r, 5)).toBeLessThan(5);
      const v = range(r, -2, 3); expect(v).toBeGreaterThanOrEqual(-2); expect(v).toBeLessThan(3);
    }
  });
});
