import type { Quality } from '../contracts';
import { isBoss } from '../core/config';
import type { GameEvent } from '../core/types';
import { Batch, Shape } from './batch';
import { AMBER, CYAN, FIRE, MINT, PINK, RED, VIRUS_COLOUR, WHITE } from './palette';
import type { Colour } from './palette';
import { Particles } from './particles';
import { Trails } from './trails';

export class FlashLimiter {
  private readonly starts = new Float64Array(3).fill(-Infinity);
  private cursor = 0;

  allow(now: number): boolean {
    if (now - this.starts[this.cursor] < 1) return false;
    this.starts[this.cursor] = now;
    this.cursor = (this.cursor + 1) % 3;
    return true;
  }
}

const RING_COUNT = 48;
const RING_STRIDE = 5;
const HEAL_LIFE = 0.65;
const BLAST_LIFE = 0.43;

export class Effects {
  readonly particles = new Particles();
  readonly trails = new Trails();
  readonly impulses = new Float32Array(12 * 4);
  private readonly limiter = new FlashLimiter();
  private readonly arcs = new Float32Array(24 * 5);
  private readonly rings = new Float32Array(RING_COUNT * RING_STRIDE);
  private ringCursor = 0;
  private arcCursor = 0;
  private impulseCursor = 0;
  private quality: Quality = 2;
  private reduced = false;
  private fraction = 0;
  time = 0;
  trauma = 0;
  flash = 0;
  chroma = 0;

  constructor(reduced: boolean) {
    this.setReducedMotion(reduced);
  }

  get warp(): number {
    return this.reduced ? 0 : 1;
  }

  setQuality(q: Quality): void {
    this.quality = q;
  }

  setReducedMotion(on: boolean): void {
    this.reduced = on;
    if (on) {
      this.trauma = 0;
      this.flash = 0;
      this.chroma = 0;
      this.impulses.fill(0);
    }
  }

  clear(): void {
    this.particles.clear();
    this.trails.clear();
    this.arcs.fill(0);
    this.rings.fill(0);
    this.impulses.fill(0);
    this.trauma = 0;
    this.flash = 0;
    this.chroma = 0;
  }

  private burst(
    x: number, y: number, count: number, colour: Colour, power = 1,
    direction?: number,
  ): void {
    const scale = (this.quality === 0 ? 0.5 : this.quality === 1 ? 0.8 : 1)
      * (this.reduced ? 0.5 : 1);
    const requested = count * scale + this.fraction;
    const n = Math.floor(requested);
    this.fraction = requested - n;
    this.particles.burst(x, y, n, colour, power, direction);
  }

  private ring(x: number, y: number, radius: number, blast: boolean): void {
    const i = this.ringCursor * RING_STRIDE;
    this.ringCursor = (this.ringCursor + 1) % RING_COUNT;
    this.rings[i] = x;
    this.rings[i + 1] = y;
    this.rings[i + 2] = radius;
    this.rings[i + 3] = blast ? BLAST_LIFE : HEAL_LIFE;
    this.rings[i + 4] = blast ? 1 : 0;
  }

  private impulse(x: number, y: number, strength: number): void {
    if (this.reduced) return;
    const i = this.impulseCursor * 4;
    this.impulseCursor = (this.impulseCursor + 1) % 12;
    this.impulses[i] = x;
    this.impulses[i + 1] = y;
    this.impulses[i + 2] = strength;
    this.impulses[i + 3] = 0;
  }

  private shake(amount: number): void {
    if (!this.reduced) this.trauma = Math.min(1, this.trauma + amount);
  }

  private illuminate(amount: number): void {
    if (!this.reduced && this.limiter.allow(this.time)) {
      this.flash = Math.min(0.25, Math.max(this.flash, amount));
    }
  }

  consume(events: readonly GameEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'heal':
          this.ring(event.x, event.y, event.radius, false);
          this.burst(event.x, event.y, 6, MINT, 0.55);
          break;
        case 'explosion':
          this.ring(event.x, event.y, event.radius, true);
          this.burst(event.x, event.y, 44, FIRE, 1.85);
          this.burst(event.x, event.y, 15, AMBER, 1.25);
          this.impulse(event.x, event.y, 42);
          this.shake(0.38);
          break;
        case 'virus_killed': {
          const boss = isBoss(event.kind);
          const count = boss ? 160 : event.kind === 'tank' ? 30
            : event.kind === 'swarm' ? 5 : 8 + Math.abs(Math.floor(event.x + event.y)) % 7;
          this.burst(event.x, event.y, count, VIRUS_COLOUR[event.kind], boss ? 2.2 : 1);
          this.impulse(event.x, event.y, boss ? 47 : 9);
          this.shake(boss ? 0.9 : 0.03);
          if (boss) this.illuminate(0.23);
          break;
        }
        case 'hit':
          this.burst(event.x, event.y, event.crit ? 8 : 2, event.crit ? WHITE : RED, 0.58);
          break;
        case 'core_hit':
          this.shake(0.35);
          this.illuminate(0.13);
          if (!this.reduced) this.chroma = 1;
          this.impulse(0, 0, 18);
          this.burst(0, 0, 14, AMBER);
          break;
        case 'pulse_hit':
          this.shake(0.19);
          break;
        case 'pulse_died':
          this.burst(event.x, event.y, 42, CYAN, 1.3);
          this.shake(0.42);
          this.impulse(event.x, event.y, 25);
          this.trails.clear();
          break;
        case 'pulse_respawned':
          this.trails.clear();
          break;
        case 'dash':
          this.burst(event.x, event.y, 18, CYAN, 1.1, event.angle + Math.PI);
          this.impulse(event.x, event.y, 7);
          break;
        case 'overload':
          this.burst(event.x, event.y, 25, CYAN, 1.2);
          this.impulse(event.x, event.y, 32);
          this.illuminate(0.12);
          break;
        case 'link_broken':
          this.burst(event.x, event.y, event.replaced ? 4 : 13, event.replaced ? CYAN : RED);
          break;
        case 'link_zap':
          this.burst(event.x, event.y, 3, CYAN, 0.6);
          break;
        case 'tether_snap':
          this.burst(event.x, event.y, 7, AMBER, 0.8);
          break;
        case 'bit_collected':
          this.burst(event.x, event.y, 2, AMBER, 0.35);
          break;
        case 'chain':
          for (let j = 2; j + 1 < event.points.length; j += 2) {
            const i = this.arcCursor * 5;
            this.arcCursor = (this.arcCursor + 1) % 24;
            this.arcs[i] = event.points[j - 2];
            this.arcs[i + 1] = event.points[j - 1];
            this.arcs[i + 2] = event.points[j];
            this.arcs[i + 3] = event.points[j + 1];
            this.arcs[i + 4] = 0.14;
          }
          break;
        case 'shoot':
          if (event.owner === 'virus') this.burst(event.x, event.y, 3, PINK, 0.45);
          break;
        case 'boss_phase':
          this.illuminate(0.13);
          break;
      }
    }
  }

  advance(dt: number): void {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.flash = Math.max(0, this.flash - dt * 1.75);
    this.chroma = Math.max(0, this.chroma - dt * 3.8);
    for (let i = 0; i < this.impulses.length; i += 4) {
      if (this.impulses[i + 2] === 0) continue;
      this.impulses[i + 3] += dt;
      if (this.impulses[i + 3] > 1.3) this.impulses[i + 2] = 0;
    }
    for (let i = 4; i < this.arcs.length; i += 5) {
      this.arcs[i] = Math.max(0, this.arcs[i] - dt);
    }
    for (let i = 3; i < this.rings.length; i += RING_STRIDE) {
      this.rings[i] = Math.max(0, this.rings[i] - dt);
    }
    this.particles.advance(dt);
    this.particles.beginFrame();
  }

  draw(batch: Batch): void {
    for (let i = 0; i < this.rings.length; i += RING_STRIDE) {
      const life = this.rings[i + 3];
      if (life <= 0) continue;
      const blast = this.rings[i + 4] > 0;
      const f = Math.min(1, life / (blast ? BLAST_LIFE : HEAL_LIFE));
      const r = this.rings[i + 2] * (1 - f * f * 0.94);
      batch.push(blast ? Shape.Blast : Shape.Heal,
        this.rings[i], this.rings[i + 1], r, r, blast ? FIRE : MINT,
        0, f, 0.4, 1, 1 - f);
    }
    this.particles.draw(batch);
    for (let i = 0; i < this.arcs.length; i += 5) {
      const life = this.arcs[i + 4];
      if (life <= 0) continue;
      const ax = this.arcs[i];
      const ay = this.arcs[i + 1];
      const bx = this.arcs[i + 2];
      const by = this.arcs[i + 3];
      let x = ax;
      let y = ay;
      for (let j = 1; j <= 7; j++) {
        const f = j / 7;
        const offset = Math.sin(j * 36.7 + i) * 9 * Math.sin(f * Math.PI);
        const nx = ax + (bx - ax) * f + offset;
        const ny = ay + (by - ay) * f - offset;
        batch.line(Shape.Thread, x, y, nx, ny, 1.5, CYAN, life / 0.14, 0.34);
        x = nx;
        y = ny;
      }
    }
  }
}
