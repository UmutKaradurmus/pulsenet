import { describe, expect, it } from 'vitest';
import { continueEndless, createWorld, stepWorld } from '../../../src/core';
import { damageVirus, compact } from '../../../src/core/combat';
import { MAX_VIRUSES } from '../../../src/core/config';
import { updateBoss } from '../../../src/core/bosses';
import { advanceWave, checkWave, scaling, startWave } from '../../../src/core/waves';
import { enemy, godStep, idle, run, sandbox } from './helpers';

describe('waves', () => {
  it('uses the exact campaign counts and minimum portal durations', () => {
    const w = createWorld(21);
    const totals = [20, 30, 41, 48, 7, 50, 65, 73, 87, 34];
    for (let wave = 1; wave <= 10; wave++) {
      startWave(w, wave);
      expect(w.wave.total).toBe(totals[wave - 1]);
      for (const s of w.sim.schedule) {
        expect(s.warning).toBeGreaterThanOrEqual(0.6);
        if (wave < 6) expect(s.elite).toBe(false);
        if (s.kind.startsWith('boss_')) {
          expect(s.warning).toBe(1.6);
          expect(s.elite).toBe(false);
        }
      }
    }
  });

  it('opens the first breach exactly one second into the run', () => {
    const w = createWorld(42);
    run(w, 59);
    expect(w.viruses).toHaveLength(0);
    stepWorld(w, idle);
    expect(w.viruses).toHaveLength(1);
    const v = w.viruses[0];
    expect(Math.sqrt(v.x * v.x + v.y * v.y)).toBeCloseTo(700);
    expect(v.spawning).toBeGreaterThan(0);
  });

  it('defers scheduled and summoned enemies at the cap', () => {
    const w = sandbox();
    for (let i = 0; i < MAX_VIRUSES; i++) enemy(w, 'crawler', 800, 0);
    w.wave.countdown = 0;
    advanceWave(w);
    expect(w.wave.remaining).toBe(w.wave.total);
    damageVirus(w, w.viruses[0], 100);
    compact(w);
    advanceWave(w);
    expect(w.viruses).toHaveLength(250);
    expect(w.wave.remaining).toBe(w.wave.total - 1);
    w.sim.deferred.push({
      kind: 'swarm', x: 0, y: 0, warning: 0.6, time: 0, elite: false,
    });
    advanceWave(w);
    expect(w.sim.deferred).toHaveLength(1);
    w.viruses.pop();
    advanceWave(w);
    expect(w.sim.deferred).toHaveLength(0);
    expect(w.viruses).toHaveLength(250);
  });

  it('carries survivors and makes old bits permanent on clear', () => {
    const w = sandbox();
    startWave(w, 2);
    w.wave.countdown = w.wave.remaining = 0;
    enemy(w, 'crawler', 700, 0);
    w.bits.push({ id: 1, x: 900, y: 0, vx: 0, vy: 0, life: 0.01, value: 1, homing: false });
    w.nodes[0].hp = 100;
    checkWave(w);
    expect(w.wave.index).toBe(3);
    expect(w.viruses).toHaveLength(1);
    expect(w.bits[0].homing).toBe(true);
    expect(w.nodes[0].hp).toBe(136);
    expect(w.score).toBe(200);
  });

  it('runs all ten schedules through victory and continues into endless', () => {
    const w = createWorld(90210);
    const visited = new Set<number>();
    for (let i = 0; i < 30000 && w.phase !== 'victory'; i++) {
      visited.add(w.wave.index);
      godStep(w);
      expect(w.viruses.length).toBeLessThanOrEqual(MAX_VIRUSES);
      for (let j = 0; j < w.viruses.length; j++) {
        damageVirus(w, w.viruses[j], 1e6);
      }
    }
    expect(visited.size).toBe(10);
    expect(w.phase).toBe('victory');
    expect(w.viruses).toHaveLength(0);
    expect(w.shots.every(s => s.owner !== 'virus')).toBe(true);
    continueEndless(w);
    expect(w.wave.endless).toBe(true);
    expect(w.wave.index).toBe(11);
    expect(scaling(11, false).hp).toBeCloseTo(1.63 * 1.12);
    expect(scaling(15, true).hp).toBeCloseTo(1.12 ** 5);
    expect(scaling(100, false).speed).toBe(1.25);
    startWave(w, 15);
    expect(w.sim.schedule[0].kind).toBe(
      w.sim.waveFiveRootkit ? 'boss_trojan' : 'boss_rootkit',
    );
    startWave(w, 20);
    expect(w.sim.schedule[0].kind).toBe('boss_hydra');
  }, 30000);

  it('prioritises defeat over victory and victory over queued offers', () => {
    const w = sandbox();
    startWave(w, 10);
    w.sim.hydraKilled = true;
    w.nodes[0].hp = 0;
    checkWave(w);
    expect(w.phase).toBe('gameover');
    const other = sandbox();
    startWave(other, 10);
    other.sim.hydraKilled = true;
    other.sim.pending = 1;
    checkWave(other);
    expect(other.phase).toBe('victory');
    continueEndless(other);
    expect(other.phase).toBe('levelup');
  });
});

describe('boss state machines', () => {
  it('locks Trojan aim, warns before charging and summons after a set', () => {
    const w = sandbox();
    startWave(w, 5);
    const v = enemy(w, 'boss_trojan', 460, 0);
    v.timer = 0;
    updateBoss(w, v);
    expect(v.state).toBe('aim');
    const angle = v.telegraphAngle;
    w.pulse.x = 800;
    for (let i = 0; i < 53; i++) updateBoss(w, v);
    expect(v.state).toBe('aim');
    expect(v.telegraphAngle).toBe(angle);
    updateBoss(w, v);
    expect(v.state).toBe('charge');
    for (let i = 0; i < 400 && String(v.state) !== 'stun'; i++) updateBoss(w, v);
    expect(v.state).toBe('stun');
    expect(w.sim.deferred).toHaveLength(4);
    const hp = v.hp;
    damageVirus(w, v, 100);
    expect(hp - v.hp).toBeCloseTo(125);
    for (const e of w.events) {
      if (e.type === 'telegraph') expect(e.duration).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('gives Hydra each beam, pauses volleys and rotates the correct arm count', () => {
    const w = sandbox();
    startWave(w, 10);
    const v = enemy(w, 'boss_hydra', 620, 0);
    updateBoss(w, v);
    const target = v.telegraphTarget;
    expect(target).toBeGreaterThan(0);
    expect(w.sim.deferred).toHaveLength(8);
    for (let i = 0; i < 70; i++) updateBoss(w, v);
    expect(w.nodes[target].offline).toBe(0);
    updateBoss(w, v);
    expect(w.nodes[target].offline).toBeGreaterThan(0);
    expect(w.shots).toHaveLength(0);
    for (let i = 0; i < 150; i++) updateBoss(w, v);
    expect(w.shots).toHaveLength(3);
    v.hp = v.maxHp * 0.6;
    updateBoss(w, v);
    expect(v.phase).toBe(1);
    expect(w.sim.deferred).toHaveLength(16);
    for (let i = 0; i < 72; i++) updateBoss(w, v);
    expect(w.nodes[target].offline).toBeGreaterThan(0);
    v.hp = v.maxHp * 0.3;
    updateBoss(w, v);
    expect(v.phase).toBe(2);
    expect(w.sim.deferred).toHaveLength(24);
    const warnings = w.events.filter(e => e.type === 'telegraph');
    expect(warnings.length).toBeGreaterThanOrEqual(3);
    for (const e of warnings) {
      if (e.type === 'telegraph') expect(e.duration).toBeGreaterThanOrEqual(0.6);
    }
  });
});
