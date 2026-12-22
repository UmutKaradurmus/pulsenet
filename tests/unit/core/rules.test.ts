import { describe, expect, it } from 'vitest';
import { STEP } from '../../../src/core';
import { NET, VIRUSES } from '../../../src/core/config';
import { rebuildGrid } from '../../../src/core/grid';
import { damageNode, networkDamage, recomputePower, regenerateNetwork } from '../../../src/core/network';
import { movePulse } from '../../../src/core/pulse';
import { advanceShots, fireShot } from '../../../src/core/shots';
import { advanceViruses } from '../../../src/core/viruses';
import { enemy, idle, sandbox } from './helpers';

/** A virus sitting on the starting core link 0-1, `t` of the way from the core. */
function onLink(kind: Parameters<typeof enemy>[1], t: number) {
  const w = sandbox();
  recomputePower(w);
  const n = w.nodes[1]!;
  const v = enemy(w, kind, n.x * t, n.y * t);
  return { w, v };
}

describe('BALANCE rules', () => {
  it('a powered link fences a crawler (x0.25) and gets bitten, but not next to the core', () => {
    const far = onLink('crawler', 0.6);
    const hp = far.w.links[0]!.hp;
    far.v.bite = 0;
    advanceViruses(far.w);
    expect(Math.hypot(far.v.vx, far.v.vy)).toBeCloseTo(far.v.speed * NET.fence);
    expect(far.w.links[0]!.hp).toBeLessThan(hp);

    const near = onLink('crawler', (NET.fenceExclusion - 5) / NET.innerRadius);
    advanceViruses(near.w);
    expect(Math.hypot(near.v.vx, near.v.vy)).toBeCloseTo(near.v.speed);
  });

  it('a powered link zaps a non-worm for the full 6 per tick', () => {
    const { w, v } = onLink('splitter', 0.6);
    networkDamage(w);
    expect(v.hp).toBeCloseTo(VIRUSES.splitter.hp - NET.zap);
  });

  it('bosses take half damage from links', () => {
    const { w, v } = onLink('boss_trojan', 0.6);
    const hp = v.hp;
    networkDamage(w);
    expect(hp - v.hp).toBeCloseTo(NET.zap * NET.bossResistance);
  });

  it('chain lightning arcs a turret hit to a neighbour for 50%', () => {
    const w = sandbox();
    w.sim.stats.chain = 1;
    const a = enemy(w, 'splitter', 700, 0);
    const b = enemy(w, 'splitter', 800, 0);
    rebuildGrid(w);
    fireShot(w, { x: 700 - a.radius, y: 0 }, 0, 'turret', 800, 8, 0.5, 10);
    advanceShots(w);
    expect(a.hp).toBeCloseTo(VIRUSES.splitter.hp - 10);
    expect(b.hp).toBeCloseTo(VIRUSES.splitter.hp - 5);
    expect(w.events.some((e) => e.type === 'chain')).toBe(true);
  });

  it('dash shockwave hits around the end point only once upgraded', () => {
    for (const damage of [0, 30] as const) {
      const w = sandbox();
      w.sim.stats.shockRadius = 140;
      w.sim.stats.shockDamage = damage;
      w.pulse.x = 300;
      w.pulse.y = 600;
      // Off the dash path (beyond reach), inside the blast at the end of it.
      const v = enemy(w, 'splitter', 500, 720);
      movePulse(w, { ...idle, moveX: 1, dash: true });
      for (let i = 0; i < 20; i++) movePulse(w, idle);
      expect(v.hp).toBeCloseTo(VIRUSES.splitter.hp - damage);
    }
  });

  it('a damaged node regenerates only after 5 quiet seconds', () => {
    const w = sandbox();
    const node = w.nodes[1]!;
    damageNode(w, node, 40);
    const hurt = node.hp;
    for (let t = 0; t < 4.9; t += STEP) regenerateNetwork(w);
    expect(node.hp).toBe(hurt);
    for (let t = 0; t < 2; t += STEP) regenerateNetwork(w);
    expect(node.hp).toBeGreaterThan(hurt);
  });
});
