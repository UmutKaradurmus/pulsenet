import { describe, expect, it } from 'vitest';
import { fillNoise, MAX_VOICES, midi, panFor } from '../../../src/audio/voices';
import { killNote, minimumInterval } from '../../../src/audio/sfx';
import {
  barRoot,
  layerCount,
  LOOKAHEAD,
  nextScheduleTime,
  STEP_TIME,
} from '../../../src/audio/music';

describe('synthesis helpers', () => {
  it('generates repeatable, bounded bipolar noise', () => {
    const first = new Float32Array(4096);
    const second = new Float32Array(4096);
    fillNoise(first);
    fillNoise(second);
    expect(first).toEqual(second);
    let sum = 0;
    let power = 0;
    for (const value of first) {
      expect(Math.abs(value)).toBeLessThanOrEqual(1);
      sum += value;
      power += value * value;
    }
    expect(Math.abs(sum / first.length)).toBeLessThan(0.05);
    expect(power / first.length).toBeGreaterThan(0.25);
  });

  it('converts notes to equal-tempered frequencies', () => {
    expect(midi(69)).toBeCloseTo(440);
    expect(midi(57)).toBeCloseTo(220);
    expect(midi(62)).toBeCloseTo(293.665, 2);
  });

  it('pans with world position and clamps extreme coordinates', () => {
    expect(panFor(0)).toBe(0);
    expect(panFor(1000)).toBeCloseTo(0.6);
    expect(panFor(-500)).toBeCloseTo(-0.3);
    expect(panFor(3000)).toBe(1);
    expect(panFor(-3000)).toBe(-1);
  });

  it('walks the D minor pentatonic scale and caps the pitch increase', () => {
    expect(Array.from({ length: 6 }, (_, i) => killNote(i + 1)))
      .toEqual([50, 53, 55, 57, 60, 62]);
    expect(killNote(13)).toBe(79);
    expect(killNote(100)).toBe(killNote(13));
    expect(killNote(0)).toBe(killNote(1));
  });

  it('sets the global voice budget and event rate limits', () => {
    expect(MAX_VOICES).toBe(24);
    expect(minimumInterval('shoot')).toBeCloseTo(1 / 12);
    expect(minimumInterval('virus_killed')).toBe(0.03);
    expect(minimumInterval('hit')).toBe(0.05);
    expect(minimumInterval('link_zap')).toBe(0.08);
    expect(minimumInterval('bit_collected')).toBe(0.025);
    expect(minimumInterval('level_up')).toBe(0);
  });
});

describe('adaptive music', () => {
  it('uses a sixteen-step bar at 112 BPM', () => {
    expect(STEP_TIME * 16).toBeCloseTo(4 * 60 / 112);
    expect(LOOKAHEAD).toBe(0.12);
  });

  it('cycles Dm, Bb, F and C during ordinary waves', () => {
    expect(Array.from({ length: 5 }, (_, i) => barRoot(i, false)))
      .toEqual([38, 34, 41, 36, 38]);
  });

  it('alternates Dm and Eb during boss waves', () => {
    expect(Array.from({ length: 4 }, (_, i) => barRoot(i, true)))
      .toEqual([38, 39, 38, 39]);
  });

  it.each([
    [0, 0],
    [0.15, 0],
    [0.151, 1],
    [0.3, 1],
    [0.301, 2],
    [0.45, 2],
    [0.451, 3],
    [0.6, 3],
    [0.601, 4],
    [0.8, 4],
    [0.801, 5],
    [1, 5],
  ])('selects additional layers at intensity %f', (value, expected) => {
    expect(layerCount(value)).toBe(expected);
  });

  it('skips elapsed scheduling time after throttling', () => {
    expect(nextScheduleTime(1.5, 42)).toBe(42);
    expect(nextScheduleTime(42.09, 42)).toBe(42.09);
    expect(nextScheduleTime(42, 42)).toBe(42);
  });
});
