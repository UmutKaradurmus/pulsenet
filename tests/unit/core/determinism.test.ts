import { describe, expect, it } from 'vitest';
import { createWorld, stepWorld } from '../../../src/core';
import type { InputFrame } from '../../../src/core';
import { MAX_EVENTS, MAX_VIRUSES, TAU } from '../../../src/core/config';
import { chance, createRng, range } from '../../../src/core/rng';
import type { Rng } from '../../../src/core/rng';
import { enemy, godStep, idle, sandbox } from './helpers';

function input(rng: Rng, frame: InputFrame): void {
  const angle = range(rng, 0, TAU);
  const strength = range(rng, 0, 1);
  frame.moveX = Math.cos(angle) * strength;
  frame.moveY = Math.sin(angle) * strength;
  frame.dash = chance(rng, 0.025);
  frame.overload = chance(rng, 0.02);
}

function finite(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (value === null || typeof value !== 'object') return true;
  for (const child of Object.values(value)) {
    if (!finite(child)) return false;
  }
  return true;
}

describe('simulation invariants', () => {
  it('replays 10,000 identical inputs with JSON-identical snapshots', () => {
    const a = createWorld(123456);
    const b = createWorld(123456);
    const rng = createRng(9876);
    const frame = { ...idle };
    for (let i = 0; i < 10000; i++) {
      input(rng, frame);
      godStep(a, frame);
      godStep(b, frame);
      if (i % 500 === 0) expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
    expect(a.sim.steps).toBe(10000);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  }, 60000);

  it('keeps numerical state finite for 20 seeds and 10,000 steps each', () => {
    const frame = { ...idle };
    for (let seed = 0; seed < 20; seed++) {
      const w = createWorld(seed);
      const rng = createRng(seed + 1000);
      for (let i = 0; i < 10000; i++) {
        input(rng, frame);
        godStep(w, frame);
        if (i % 250 === 0 && !finite(w)) {
          throw new Error(`Non-finite state at seed ${seed}, step ${i}`);
        }
        if (w.viruses.length > MAX_VIRUSES) throw new Error('Enemy cap exceeded');
      }
      expect(w.sim.steps).toBe(10000);
      expect(finite(w)).toBe(true);
    }
  }, 180000);

  it('appends events, bounds the buffer and freezes on a terminal phase', () => {
    const w = sandbox();
    for (let i = 0; i < MAX_EVENTS + 10; i++) {
      w.events.push({ type: 'level_up', level: i });
    }
    stepWorld(w, idle);
    expect(w.events).toHaveLength(MAX_EVENTS);
    expect(w.events[0]).toEqual({ type: 'level_up', level: 11 });
    w.phase = 'gameover';
    const snapshot = JSON.stringify(w);
    stepWorld(w, idle);
    expect(JSON.stringify(w)).toBe(snapshot);
  });

  it('logs the average cost of 60 seconds with 250 active viruses', () => {
    const w = sandbox();
    for (let i = 0; i < MAX_VIRUSES; i++) {
      const angle = TAU * i / MAX_VIRUSES;
      const radius = 400 + (i % 8) * 60;
      const v = enemy(w, 'tank', radius * Math.cos(angle), radius * Math.sin(angle));
      v.hp = v.maxHp = 1e9;
    }
    const steps = 3600;
    const begin = performance.now();
    for (let i = 0; i < steps; i++) godStep(w);
    const average = (performance.now() - begin) / steps;
    console.info(`250 viruses, 60 simulated seconds: ${average.toFixed(3)} ms/step`);
    expect(w.viruses).toHaveLength(MAX_VIRUSES);
    expect(w.sim.steps).toBe(steps);
  }, 120000);
});
