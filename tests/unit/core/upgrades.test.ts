import { describe, expect, it } from 'vitest';
import { chooseUpgrade, stepWorld, UPGRADES } from '../../../src/core';
import type { UpgradeId } from '../../../src/core';
import { advanceBits } from '../../../src/core/bits';
import { derive, openOffers } from '../../../src/core/upgrades';
import { damageNode } from '../../../src/core/network';
import { idle, run, sandbox } from './helpers';

const ids = Object.keys(UPGRADES) as UpgradeId[];

describe('upgrade choices', () => {
  it('has all branches and rarities, and pauses every system during choices', () => {
    expect(ids.length).toBeGreaterThanOrEqual(16);
    expect(new Set(ids.map(id => UPGRADES[id].rarity)).size).toBe(3);
    const w = sandbox();
    w.sim.pending = 2;
    openOffers(w);
    expect(w.phase).toBe('levelup');
    expect(new Set(w.offers.map(id => UPGRADES[id].branch)).size).toBe(3);
    const snapshot = JSON.stringify(w);
    stepWorld(w, { ...idle, dash: true });
    chooseUpgrade(w, -1);
    chooseUpgrade(w, 3);
    chooseUpgrade(w, 0.5);
    expect(JSON.stringify(w)).toBe(snapshot);
    const pick = w.offers[0];
    chooseUpgrade(w, 0);
    expect(w.upgrades[pick]).toBe(1);
    expect(w.phase).toBe('levelup');
    chooseUpgrade(w, 0);
    expect(w.phase).toBe('playing');
  });

  it('never includes a maxed id and heals when all upgrades are exhausted', () => {
    const w = sandbox();
    for (const id of ids) w.upgrades[id] = UPGRADES[id].maxLevel;
    w.upgrades.magnet = 2;
    w.upgrades.pierce = 2;
    derive(w);
    w.sim.pending = 1;
    openOffers(w);
    expect(w.offers.slice().sort()).toEqual(['magnet', 'pierce']);
    chooseUpgrade(w, 0);
    w.upgrades.magnet = 3;
    w.upgrades.pierce = 3;
    w.nodes[0].hp = 10;
    w.sim.pending = 1;
    openOffers(w);
    expect(w.phase).toBe('playing');
    expect(w.nodes[0].hp).toBe(60);
  });

  it('queues multiple levels and retains excess XP', () => {
    const w = sandbox();
    w.bits.push({
      id: 1, x: w.pulse.x, y: w.pulse.y, vx: 0, vy: 0,
      value: 27, life: 14, homing: false,
    });
    advanceBits(w);
    expect(w.level).toBe(3);
    expect(w.xp).toBe(3);
    expect(w.xpToNext).toBe(24);
    expect(w.sim.pending).toBe(2);
  });

  it('derives additive stats and grants existing links their HP difference', () => {
    const w = sandbox();
    w.links[0].hp = 30;
    w.upgrades = {
      rapid_fire: 2, pulse_damage: 2, multishot: 1, link_hp: 2,
      link_capacity: 2, core_hp: 1, shield_regen: 2, node_repair: 2,
      dash_cooldown: 2, turret_range: 2,
    };
    derive(w);
    expect(w.sim.stats.interval).toBeCloseTo(0.25 / 1.3);
    expect(w.sim.stats.damage).toBeCloseTo(9.8);
    expect(w.links[0].hp).toBe(110);
    expect(w.links[0].maxHp).toBe(160);
    expect(w.nodes[0].maxHp).toBe(310);
    expect(w.maxLinks).toBe(11);
    expect(w.pulse.dashCooldownMax).toBeCloseTo(2.2 * 0.8 ** 2);
    expect(w.sim.stats.turretRange).toBeCloseTo(390);
    expect(w.sim.stats.reboot).toBe(7);
    expect(w.maxShield).toBe(80);
    damageNode(w, w.nodes[0], 20);
    run(w, 299);
    expect(w.shield).toBe(0);
    run(w, 61);
    expect(w.shield).toBeCloseTo(20, 0);
  });
});
