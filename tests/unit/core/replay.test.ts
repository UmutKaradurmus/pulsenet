import { describe, expect, it } from 'vitest';
import { createWorld, dailyMutator, dailySeed, MUTATORS, Recorder, replay } from '../../../src/core';
import { atan2, cos, sin } from '../../../src/core/math';
import { playRun } from '../../balance/bots';

describe('deterministic maths', () => {
  it('matches the native functions to 1e-12', () => {
    for (let i = -4000; i <= 4000; i++) {
      const x = i * 0.0137;
      expect(Math.abs(sin(x) - Math.sin(x))).toBeLessThan(1e-12);
      expect(Math.abs(cos(x) - Math.cos(x))).toBeLessThan(1e-12);
      const y = Math.sin(i) * 900, z = Math.cos(i * 1.7) * 900;
      expect(Math.abs(atan2(y, z) - Math.atan2(y, z))).toBeLessThan(1e-12);
    }
    expect([atan2(0, 1), atan2(1, 0), atan2(0, -1), atan2(-1, 0), atan2(0, 0)])
      .toEqual([0, Math.PI / 2, Math.PI, -Math.PI / 2, 0]);
  });

  it('gives the bits recorded when this was written, in any engine', () => {
    expect([sin(1.234), cos(5.678), atan2(-3.3, 7.7)].map((v) => v.toString())).toMatchSnapshot();
  });
});

describe('replay', () => {
  it('reproduces bot runs exactly, including upgrades', () => {
    for (const seed of [1, 2, 3, 4]) {
      const recorder = new Recorder();
      const { outcome } = playRun(seed, 'good', 600, recorder);
      const data = recorder.finish();
      const result = replay(seed, null, data, 60 * 600);
      expect(result).toMatchObject({ score: outcome.score, wave: outcome.wave, won: outcome.won, kills: outcome.kills });
      expect(data.length).toBeLessThan(60000);
    }
  });

  it('gives a different result for another seed and rejects malformed data', () => {
    const recorder = new Recorder();
    const { outcome } = playRun(1, 'idle', 600, recorder);
    const data = recorder.finish();
    expect(replay(1, null, data, 36000)?.score).toBe(outcome.score);
    expect(replay(2, null, data, 36000)?.score).not.toBe(outcome.score);
    expect(replay(1, null, data, 100)).toBeNull();
    expect(replay(1, null, data.slice(0, -1), 36000)).toBeNull();
    expect(replay(1, null, new Uint8Array(0), 36000)).toBeNull();
    for (const bad of [[0x40], [0x80], [0xc0], [0x0f], [0x0f, 1], [0x0f, 1, 0x80], [0x0f, 1, 0], [0x0f, 1, 255, 255, 255, 255, 1]]) {
      expect(replay(1, null, new Uint8Array(bad), 36000)).toBeNull();
    }
    for (let s = 0; s < 200; s++) {
      const junk = Uint8Array.from({ length: 40 }, (_, i) => (Math.sin(s * 99 + i * 7) * 1e4) & 255);
      expect(() => replay(1, null, junk, 2000)).not.toThrow();
    }
  });

  it('keeps cardinal directions and full speed exact', () => {
    const r = new Recorder();
    expect(r.frame({ moveX: 1, moveY: 0, dash: false, overload: false })).toMatchObject({ moveX: 1, moveY: 0 });
    const up = r.frame({ moveX: 0, moveY: -1, dash: true, overload: false });
    expect(up.moveY).toBeCloseTo(-1, 12);
    expect(up.dash).toBe(true);
    expect(r.frame({ moveX: 0, moveY: 0, dash: false, overload: false })).toMatchObject({ moveX: 0, moveY: 0 });
  });
});

describe('daily challenge', () => {
  it('is stable per day and uses every rule', () => {
    expect(dailySeed('2026-12-22')).toBe(dailySeed('2026-12-22'));
    expect(dailySeed('2026-12-22')).not.toBe(dailySeed('2026-12-23'));
    const seen = new Set(Array.from({ length: 60 }, (_, i) => dailyMutator(`2027-01-${i}`)));
    expect(seen.size).toBe(MUTATORS.length);
    expect(createWorld(1, 'glass').mutator).toBe('glass');
  });
});
