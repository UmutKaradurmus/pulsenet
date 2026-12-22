import { describe, expect, it } from 'vitest';
import { createWorld, STEP, stepWorld } from '../../../src/core';
import { NET, VIRUSES } from '../../../src/core/config';
import { compact } from '../../../src/core/combat';
import { distance, inTriangle, segmentDistanceSq } from '../../../src/core/geometry';
import {
  connect, damageNode, fireTurrets, linked, recomputePower, updateTether,
} from '../../../src/core/network';
import { enemy, idle, run, sandbox } from './helpers';

describe('seeded layout', () => {
  it('keeps neighbouring inner nodes and outer firewalls reachable over 200 seeds', () => {
    for (let seed = 0; seed < 200; seed++) {
      const w = createWorld(seed);
      const n = w.nodes;
      expect(n).toHaveLength(10);
      expect(w.links).toHaveLength(2);
      let doubleReach = 0;
      for (let i = 1; i <= 4; i++) {
        expect(distance(n[0], n[i])).toBeCloseTo(300);
        expect(distance(n[i], n[i % 4 + 1])).toBeLessThanOrEqual(460);
        expect(distance(n[0], n[i])).toBeLessThanOrEqual(460);
      }
      for (let i = 5; i <= 9; i++) {
        expect(distance(n[0], n[i])).toBeCloseTo(540);
        let reaches = 0;
        for (let j = 1; j <= 4; j++) {
          if (distance(n[i], n[j]) <= w.linkRange) reaches++;
        }
        expect(reaches).toBeGreaterThanOrEqual(1);
        if (reaches >= 2) doubleReach++;
      }
      expect(doubleReach).toBeGreaterThanOrEqual(2);
    }
  });

  it('handles both triangle windings and degenerate segments', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 3, y: 0 };
    const c = { x: 0, y: 3 };
    const p = { x: 1, y: 1 };
    expect(inTriangle(p, a, b, c)).toBe(true);
    expect(inTriangle(p, c, b, a)).toBe(true);
    expect(segmentDistanceSq(p, a, a)).toBe(2);
  });
});

describe('network', () => {
  it('chains contacts, rejects duplicates and snaps beyond link range', () => {
    const w = sandbox();
    const touch = (id: number): void => {
      w.pulse.x = w.nodes[id].x;
      w.pulse.y = w.nodes[id].y;
      updateTether(w);
    };
    touch(1);
    touch(2);
    expect(linked(w, 1, 2)).toBe(true);
    expect(w.pulse.tether).toBe(2);
    touch(1);
    expect(w.links).toHaveLength(3);
    w.pulse.x = w.nodes[1].x + 461;
    w.pulse.y = w.nodes[1].y;
    updateTether(w);
    expect(w.events.some(e => e.type === 'tether_snap')).toBe(true);
    expect(connect(w, 0, 5)).toBe(false);
  });

  it('replaces the oldest link at seven', () => {
    const w = sandbox();
    for (const [a, b] of [[0, 3], [0, 4], [1, 2], [2, 3], [3, 4]]) {
      expect(connect(w, a, b)).toBe(true);
    }
    expect(w.links).toHaveLength(7);
    w.links[0].age = 12;
    expect(connect(w, 4, 1)).toBe(true);
    compact(w);
    expect(w.links).toHaveLength(7);
    expect(linked(w, 0, 1)).toBe(false);
    expect(linked(w, 1, 4)).toBe(true);
    expect(w.events.some(e => e.type === 'link_broken' && e.replaced)).toBe(true);
  });

  it('only fires from connected nodes and propagates BFS hops', () => {
    const w = sandbox();
    connect(w, 3, 4);
    recomputePower(w);
    const n = w.nodes[3];
    enemy(w, 'crawler', n.x, n.y);
    fireTurrets(w);
    expect(n.cooldown).toBe(0);
    connect(w, 2, 3);
    recomputePower(w);
    fireTurrets(w);
    expect(n.cooldown).toBeGreaterThan(0);
    expect(w.sim.hops[3]).toBe(2);
    expect(w.sim.hops[4]).toBe(3);
  });

  it('slows by 35%, burns once and preserves an existing triangle', () => {
    const w = sandbox();
    connect(w, 1, 2);
    recomputePower(w);
    expect(w.firewalls).toHaveLength(1);
    const a = w.nodes[1];
    const b = w.nodes[2];
    const v = enemy(w, 'crawler', (a.x + b.x) / 3, (a.y + b.y) / 3);
    const hp = v.hp;
    stepWorld(w, idle);
    expect(Math.sqrt(v.vx ** 2 + v.vy ** 2)).toBeCloseTo(VIRUSES.crawler.speed * 0.65);
    expect(hp - v.hp).toBeCloseTo(24 * STEP);
    const age = w.firewalls[0].age;
    connect(w, 0, 3);
    recomputePower(w);
    expect(w.firewalls[0].age).toBe(age);
    expect(w.events.filter(e => e.type === 'firewall_formed')).toHaveLength(1);
  });

  it('drops links, snaps the tether and reboots after twelve seconds', () => {
    const w = sandbox();
    connect(w, 1, 2);
    recomputePower(w);
    w.pulse.tether = 1;
    const n = w.nodes[1];
    damageNode(w, n, NET.nodeHp);
    compact(w);
    expect(n.offline).toBe(12);
    expect(w.pulse.tether).toBe(-1);
    expect(w.firewalls).toHaveLength(0);
    expect(w.links.every(l => l.a !== 1 && l.b !== 1)).toBe(true);
    expect(connect(w, 0, 1)).toBe(false);
    run(w, 719);
    expect(n.offline).toBeGreaterThan(0);
    run(w, 1);
    expect(n.offline).toBe(0);
    expect(n.hp).toBe(n.maxHp);
    expect(n.powered).toBe(false);
  });
});
