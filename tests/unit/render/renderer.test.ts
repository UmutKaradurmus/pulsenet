import { describe, expect, it } from 'vitest';
import { createWorld, stepWorld } from '../../../src/core';
import type { GameEvent } from '../../../src/core/types';
import { Batch, CAPACITY, Shape, STRIDE } from '../../../src/render/batch';
import { Camera } from '../../../src/render/camera';
import { Effects, FlashLimiter } from '../../../src/render/fx';
import { buildScene } from '../../../src/render';
import { CYAN } from '../../../src/render/palette';
import { PARTICLE_CAPACITY, Particles } from '../../../src/render/particles';

describe('camera', () => {
  it.each([[360, 800], [1440, 720], [900, 900]])(
    'round trips CSS coordinates at %i × %i',
    (width, height) => {
      const camera = new Camera();
      camera.resize(width, height);
      camera.shake(0.9, 3.4);
      camera.follow(400, -700, 0, true);
      for (const [x, y] of [[0, 0], [-900, 100], [320, -471], [1000, 0]]) {
        const css = camera.worldToScreen(x, y);
        const point = camera.screenToWorld(css.x, css.y);
        expect(point.x).toBeCloseTo(x, 8);
        expect(point.y).toBeCloseTo(y, 8);
      }
      // Wherever the pulse goes, it, the arena edge beside it and all nodes stay visible.
      for (let a = 0; a < Math.PI * 2; a += 0.3) {
        const dx = Math.cos(a), dy = Math.sin(a);
        camera.follow(dx * 970, dy * 970, 0, true);
        for (const r of [970, -545]) {
          const s = camera.worldToScreen(dx * r, dy * r);
          expect(s.x).toBeGreaterThanOrEqual(0); expect(s.x).toBeLessThanOrEqual(width);
          expect(s.y).toBeGreaterThanOrEqual(0); expect(s.y).toBeLessThanOrEqual(height);
        }
      }
    },
  );

  it('enlarges actors only on small viewports', () => {
    const camera = new Camera();
    camera.resize(360, 800);
    expect(camera.actorScale).toBe(1.35);
    camera.resize(1600, 900);
    expect(camera.actorScale).toBe(1);
    camera.shake(0, 9);
    expect(Math.abs(camera.shakeX) + Math.abs(camera.shakeY)).toBe(0);
  });
});

describe('flash safety', () => {
  it('admits three starts in a rolling second', () => {
    const limiter = new FlashLimiter();
    expect(limiter.allow(0)).toBe(true);
    expect(limiter.allow(0.1)).toBe(true);
    expect(limiter.allow(0.2)).toBe(true);
    expect(limiter.allow(0.99)).toBe(false);
    expect(limiter.allow(1)).toBe(true);
    expect(limiter.allow(1.05)).toBe(false);
    expect(limiter.allow(1.11)).toBe(true);
  });

  it('limits simultaneous requests and caps opacity', () => {
    const fx = new Effects(false);
    const event: GameEvent = { type: 'core_hit', amount: 18 };
    for (let i = 0; i < 20; i++) fx.consume([event]);
    expect(fx.flash).toBeGreaterThan(0);
    expect(fx.flash).toBeLessThanOrEqual(0.25);
    fx.advance(0.3);
    fx.consume([event]);
    expect(fx.flash).toBe(0);
  });

  it('disables motion effects immediately and prevents reactivation', () => {
    const fx = new Effects(false);
    const events: GameEvent[] = [
      { type: 'core_hit', amount: 20 },
      { type: 'overload', x: 40, y: 60 },
    ];
    fx.consume(events);
    expect(fx.trauma).toBeGreaterThan(0);
    expect(fx.chroma).toBeGreaterThan(0);
    fx.setReducedMotion(true);
    fx.consume(events);
    fx.advance(1 / 60);
    expect(fx.trauma).toBe(0);
    expect(fx.flash).toBe(0);
    expect(fx.chroma).toBe(0);
    expect(fx.warp).toBe(0);
    expect(fx.impulses.every(value => value === 0)).toBe(true);
  });
});

describe('fixed pools', () => {
  it('enforces both the frame budget and the particle capacity', () => {
    const particles = new Particles();
    particles.burst(0, 0, 4000, CYAN);
    particles.burst(0, 0, 4000, CYAN);
    expect(particles.count).toBe(200);
    for (let i = 0; i < 20; i++) {
      particles.beginFrame();
      particles.burst(10, 20, 200, CYAN);
      expect(particles.count).toBeLessThanOrEqual(PARTICLE_CAPACITY);
    }
    expect(particles.count).toBe(1500);
    particles.advance(2);
    expect(particles.count).toBe(0);
  });

  it('halves emission for low quality and reduced motion independently', () => {
    const event: GameEvent = {
      type: 'virus_killed', kind: 'boss_hydra', x: 0, y: 0,
      elite: false, radius: 100, score: 2500,
    };
    const fx = new Effects(true);
    fx.setQuality(0);
    fx.consume([event]);
    expect(fx.particles.count).toBe(40);
  });

  it('never overruns instance storage', () => {
    const batch = new Batch();
    const storage = batch.data;
    for (let i = 0; i < CAPACITY + 100; i++) {
      batch.push(Shape.Spark, i, 0, 1, 1, CYAN);
    }
    expect(batch.count).toBe(CAPACITY);
    expect(batch.data.length).toBe(CAPACITY * STRIDE);
    batch.reset();
    expect(batch.count).toBe(0);
    expect(batch.data).toBe(storage);
  });
});

describe('scene builders', () => {
  it('preserves the simulation and produces finite instances', () => {
    const world = createWorld(712);
    for (let i = 0; i < 180; i++) {
      stepWorld(world, { moveX: 0, moveY: 0, dash: false, overload: false });
    }
    world.firewalls.push({ a: 0, b: 1, c: 2, age: 0.23 });
    world.pulse.tether = 1;
    world.pulse.tetherTarget = 2;
    world.nodes[3].offline = 6;
    world.shield = 20;
    world.maxShield = 40;
    world.shockwaves.push({ x: 0, y: 0, radius: 90, maxRadius: 260, delay: 0, damage: 60, hits: [] });
    const before = JSON.stringify(world);
    const fx = new Effects(false);
    const batch = new Batch();
    fx.consume(world.events);
    for (let i = 0; i < 5; i++) {
      fx.advance(1 / 60);
      buildScene(batch, world, fx, 1.35, 0.55, 1 / 60);
      expect(batch.count).toBeGreaterThan(world.nodes.length);
      for (let j = 0; j < batch.count * STRIDE; j++) {
        expect(Number.isFinite(batch.data[j])).toBe(true);
      }
    }
    expect(JSON.stringify(world)).toBe(before);
  });

  it('distinguishes powered, unpowered and rebooting nodes', () => {
    const world = createWorld(3);
    world.nodes[1].powered = true;
    world.nodes[2].powered = false;
    world.nodes[3].offline = 5;
    const batch = new Batch();
    buildScene(batch, world, new Effects(false), 1, 0, 0);
    const states = new Set<number>();
    for (let i = 0; i < batch.count; i++) {
      const base = i * STRIDE;
      if (batch.data[base + 5] === Shape.Node) states.add(batch.data[base + 6]);
    }
    expect(states).toEqual(new Set([-1, 0, 1]));
  });
});
