import { describe, expect, it } from 'vitest';
import { BOMBER, ROOTKIT } from '../../../src/core/config';
import { hijackNode } from '../../../src/core/network';
import { Batch, Shape, STRIDE } from '../../../src/render/batch';
import { Effects } from '../../../src/render/fx';
import { drawTelegraphs, drawViruses } from '../../../src/render/scene-actors';
import { drawNodes } from '../../../src/render/scene-network';
import { fragment } from '../../../src/render/shaders/sdf';
import { enemy, sandbox } from '../core/helpers';

function instances(batch: Batch, shape: Shape): number[] {
  const matches: number[] = [];
  for (let i = 0; i < batch.count; i++) {
    const base = i * STRIDE;
    if (batch.data[base + 5] === shape) matches.push(base);
  }
  return matches;
}

describe('version 0.2 rendering', () => {
  it('uses a distinct SDF for each new virus', () => {
    const w = sandbox();
    enemy(w, 'phantom', 500, 0).phased = false;
    enemy(w, 'medic', 600, 0);
    enemy(w, 'bomber', 700, 0);
    enemy(w, 'boss_rootkit', 800, 0);
    const before = JSON.stringify(w);
    const batch = new Batch();
    drawViruses(batch, w, 1, 0, 1);
    for (const shape of [Shape.Phantom, Shape.Medic, Shape.Bomber, Shape.Rootkit]) {
      expect(instances(batch, shape)).toHaveLength(1);
      expect(fragment).toContain(`shape == ${shape}`);
    }
    expect(fragment).toContain('discard;');
    expect(JSON.stringify(w)).toBe(before);
  });

  it('draws only a faint outline for a phased elite, including at low HP', () => {
    const w = sandbox();
    const ghost = enemy(w, 'phantom', 600, 0);
    ghost.elite = true;
    ghost.hp = 1;
    ghost.hitFlash = 1;
    const batch = new Batch();
    for (let i = 0; i < 120; i++) {
      batch.reset();
      drawViruses(batch, w, i / 60, 0, 1);
      expect(batch.count).toBe(1);
      expect(batch.data[5]).toBe(Shape.Phantom);
      expect(batch.data[7]).toBe(-1);
      expect(batch.data[11]).toBeGreaterThan(0);
      expect(batch.data[11]).toBeLessThanOrEqual(0.3);
      expect(batch.data[14]).toBe(0);
    }
  });

  it('keeps the danger circle at the simulation radius at every actor scale', () => {
    const w = sandbox();
    const bomb = enemy(w, 'bomber', 700, 0);
    bomb.telegraph = 0.5;
    const batch = new Batch();
    for (const scale of [1, 1.35, 2]) {
      batch.reset();
      drawTelegraphs(batch, w, 0, scale);
      expect(batch.count).toBe(1);
      expect(batch.data[5]).toBe(Shape.Danger);
      expect(batch.data[2]).toBe(BOMBER.radius);
      expect(batch.data[3]).toBe(BOMBER.radius);
      expect(batch.data[6]).toBeCloseTo(0.5);
    }
  });

  it('draws simultaneous Rootkit ring and beam warnings', () => {
    const w = sandbox();
    const boss = enemy(w, 'boss_rootkit', 520, 0);
    boss.telegraphTarget = 1;
    boss.telegraph = 0.4;
    boss.ringWarning = 0.7;
    const batch = new Batch();
    drawTelegraphs(batch, w, 1, 1);
    expect(instances(batch, Shape.Thread)).toHaveLength(1);
    expect(instances(batch, Shape.Bracket)).toHaveLength(1);
    expect(instances(batch, Shape.Warning)).toHaveLength(ROOTKIT.shots[0]);
  });

  it('draws a hijacked node with countdown, barrel and pulsing brackets', () => {
    const w = sandbox();
    const node = w.nodes[1];
    hijackNode(w, node);
    node.hijacked = 8;
    node.aim = 1.25;
    node.cooldown = 0;
    const batch = new Batch();
    drawNodes(batch, w, 1);
    const hacked = instances(batch, Shape.Node).find(i => batch.data[i + 6] === 2);
    expect(hacked).toBeDefined();
    expect(batch.data[hacked! + 7]).toBeCloseTo(0.5);
    expect(instances(batch, Shape.Bracket)).toHaveLength(1);
    expect(instances(batch, Shape.Warning)).toHaveLength(1);
    expect(instances(batch, Shape.Barrel).some(i => batch.data[i + 4] === 1.25)).toBe(true);
  });

  it('expands and expires heal and explosion rings, with sparks and a grid impulse', () => {
    const fx = new Effects(false);
    const batch = new Batch();
    fx.consume([
      { type: 'heal', x: 10, y: 20, radius: 190 },
      { type: 'explosion', x: 60, y: 80, radius: 150 },
    ]);
    expect(fx.particles.count).toBeGreaterThan(0);
    expect(fx.impulses[2]).toBeGreaterThan(30);
    fx.advance(0.05);
    fx.draw(batch);
    const first = instances(batch, Shape.Heal)[0];
    const radius = batch.data[first + 2];
    expect(instances(batch, Shape.Blast)).toHaveLength(1);
    batch.reset();
    fx.advance(0.1);
    fx.draw(batch);
    expect(batch.data[instances(batch, Shape.Heal)[0] + 2]).toBeGreaterThan(radius);
    batch.reset();
    fx.advance(1);
    fx.draw(batch);
    expect(instances(batch, Shape.Heal)).toHaveLength(0);
    expect(instances(batch, Shape.Blast)).toHaveLength(0);
  });

  it('retains attack readability with reduced motion and clears pooled effects', () => {
    const fx = new Effects(true);
    const batch = new Batch();
    fx.consume([{ type: 'explosion', x: 0, y: 0, radius: 150 }]);
    expect(fx.trauma).toBe(0);
    expect(fx.flash).toBe(0);
    expect(fx.impulses.every(x => x === 0)).toBe(true);
    fx.advance(0.01);
    fx.draw(batch);
    expect(instances(batch, Shape.Blast)).toHaveLength(1);
    fx.clear();
    batch.reset();
    fx.draw(batch);
    expect(batch.count).toBe(0);
  });
});
