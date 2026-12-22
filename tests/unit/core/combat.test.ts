import { describe, expect, it } from 'vitest';
import { comboMultiplier, STEP, stepWorld } from '../../../src/core';
import { damageVirus } from '../../../src/core/combat';
import { ENEMY, NET, PLAYER } from '../../../src/core/config';
import { rebuildGrid } from '../../../src/core/grid';
import { activateOverload, advanceShockwaves } from '../../../src/core/overload';
import { damagePulse } from '../../../src/core/pulse';
import { advanceShots, fireShot } from '../../../src/core/shots';
import { advanceViruses } from '../../../src/core/viruses';
import { enemy, idle, run, sandbox } from './helpers';

describe('pulse and damage', () => {
  it('travels 200 units, hits each target once and measures cooldown from launch', () => {
    const w = sandbox();
    w.sim.fireTimer = 10;
    for (const n of w.nodes) n.cooldown = 10;
    const v = enemy(w, 'tank', 100, w.pulse.y);
    v.speed = 0;
    v.zap = 10;
    stepWorld(w, { ...idle, dash: true, moveX: 1 });
    run(w, 11);
    expect(w.pulse.x).toBeCloseTo(200);
    expect(w.pulse.dashTime).toBe(0);
    expect(w.pulse.dashCooldown).toBeCloseTo(2.2 - 11 * STEP);
    expect(v.maxHp - v.hp).toBeCloseTo(38);
    expect(w.pulse.hp).toBe(100);
  });

  it('regenerates, dies, resets combo and respawns invulnerable', () => {
    const w = sandbox();
    damagePulse(w, 20);
    damagePulse(w, 20);
    expect(w.pulse.hp).toBe(80);
    run(w, 300);
    expect(w.pulse.hp).toBeCloseTo(84, 0);
    w.combo = 8;
    damagePulse(w, 100);
    expect(w.combo).toBe(0);
    expect(w.pulse.alive).toBe(false);
    run(w, 179);
    expect(w.pulse.alive).toBe(false);
    run(w, 1);
    expect(w.pulse.alive).toBe(true);
    expect(w.pulse.invuln).toBe(2);
    expect(w.pulse.y).toBe(80);
  });

  it('caps combo at four and scores after incrementing', () => {
    const w = sandbox();
    const v = enemy(w, 'crawler', 600, 0);
    damageVirus(w, v, 100);
    damageVirus(w, v, 100);
    expect(w.kills).toBe(1);
    expect(w.score).toBe(11);
    expect(w.overload).toBeCloseTo(0.03);
    expect(comboMultiplier(60)).toBe(4);
    expect(comboMultiplier(100)).toBe(4);
    run(w, 180);
    expect(w.combo).toBe(0);
  });

  it('pierces without damaging the same target twice', () => {
    const w = sandbox();
    const a = enemy(w, 'crawler', 100, 0);
    const b = enemy(w, 'crawler', 150, 0);
    fireShot(w, w.nodes[0], 0, 'pulse', 950, 8, 0.5, 10, 1);
    rebuildGrid(w);
    for (let i = 0; i < 12; i++) advanceShots(w);
    expect(a.hp).toBe(14);
    expect(b.hp).toBe(16);
    expect(w.shots[0].dead).toBe(true);
  });

  it('stacks overload waves, erases hostile shots and recharges on kills', () => {
    const w = sandbox();
    const n = w.nodes[1];
    const v = enemy(w, 'tank', n.x / 2, n.y / 2);
    const crawler = enemy(w, 'crawler', 0, 0);
    fireShot(w, w.nodes[0], 0, 'virus', 230, 11, 3.5, 10);
    w.overload = 1;
    activateOverload(w);
    expect(w.shockwaves).toHaveLength(3);
    expect(w.shockwaves[1].delay).toBeCloseTo(0.12);
    rebuildGrid(w);
    for (let i = 0; i < 40; i++) advanceShockwaves(w);
    expect(v.hp).toBe(170 - 2 * 58);
    expect(crawler.dead).toBe(true);
    expect(w.overload).toBeGreaterThan(0);
    expect(w.shots[0].dead).toBe(true);
  });
});

describe('virus behaviours', () => {
  it('keeps materialising viruses harmless and invulnerable', () => {
    const w = sandbox();
    const v = enemy(w, 'crawler', 0, PLAYER.spawnY, false, ENEMY.spawn);
    damageVirus(w, v, 100);
    run(w, 35);
    expect(v.hp).toBe(v.maxHp);
    expect(w.pulse.hp).toBe(w.pulse.maxHp);
  });

  it('crawler bites the core and a swarm weaves', () => {
    const w = sandbox();
    const crawler = enemy(w, 'crawler', 70, 0);
    const swarm = enemy(w, 'swarm', 600, 0);
    crawler.bite = 0;
    w.sim.steps = 1;
    advanceViruses(w);
    expect(w.nodes[0].hp).toBe(NET.coreHp - 6);
    expect(crawler.vx).toBe(0);
    expect(swarm.vy).not.toBe(0);
  });

  it('worms latch to links and resist zap', () => {
    const w = sandbox();
    const n = w.nodes[1];
    const v = enemy(w, 'worm', n.x / 2, n.y / 2);
    v.bite = 0;
    stepWorld(w, idle);
    expect(w.links[0].hp).toBe(68);
    expect(v.vx).toBe(0);
    expect(v.hp).toBeCloseTo(34.5);
  });

  it('tank armour applies to hits and leaves continuous burn intact', () => {
    const w = sandbox();
    const v = enemy(w, 'tank', 0, 0);
    damageVirus(w, v, 10);
    damageVirus(w, v, 1);
    damageVirus(w, v, 0.4, false, true);
    expect(v.hp).toBeCloseTo(160.6);
  });

  it('shooters warn before firing', () => {
    const w = sandbox();
    const v = enemy(w, 'shooter', 340, 80);
    v.shotTimer = 0;
    w.sim.steps = 1;
    advanceViruses(w);
    expect(v.state).toBe('aim');
    for (let i = 0; i < 35; i++) advanceViruses(w);
    expect(w.shots).toHaveLength(0);
    advanceViruses(w);
    expect(w.shots[0].owner).toBe('virus');
    expect(w.shots[0].radius).toBe(11);
  });

  it('splitters defer three ordinary swarm with a 0.6 second portal', () => {
    const w = sandbox();
    w.wave.index = 6;
    const v = enemy(w, 'splitter', 600, 0, true);
    damageVirus(w, v, 1000);
    expect(w.sim.deferred).toHaveLength(3);
    for (const s of w.sim.deferred) {
      expect(s.kind).toBe('swarm');
      expect(s.elite).toBe(false);
      expect(s.warning).toBe(0.6);
      expect((s.x - v.x) ** 2 + (s.y - v.y) ** 2).toBeLessThanOrEqual(400.000001);
    }
  });

  it('gates elites and multiplies HP, damage, score, charge and bit value', () => {
    const w = sandbox();
    w.wave.index = 5;
    expect(enemy(w, 'crawler', 600, 0, true).elite).toBe(false);
    w.wave.index = 6;
    const normal = enemy(w, 'crawler', 600, 0);
    const elite = enemy(w, 'crawler', 650, 0, true);
    expect(elite.maxHp / normal.maxHp).toBeCloseTo(2.2);
    expect(elite.damageScale / normal.damageScale).toBeCloseTo(1.5);
    expect(elite.radius / normal.radius).toBeCloseTo(1.15);
    damageVirus(w, elite, 1000);
    expect(w.bits[0].value).toBe(5);
    expect(w.score).toBe(32);
    expect(w.overload).toBeCloseTo(0.06);
  });
});
