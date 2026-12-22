import { Batch, Shape } from './batch';
import type { Colour } from './palette';
import { CYAN } from './palette';

export const PARTICLE_CAPACITY = 1500;

export class Particles {
  private readonly x = new Float32Array(PARTICLE_CAPACITY);
  private readonly y = new Float32Array(PARTICLE_CAPACITY);
  private readonly vx = new Float32Array(PARTICLE_CAPACITY);
  private readonly vy = new Float32Array(PARTICLE_CAPACITY);
  private readonly age = new Float32Array(PARTICLE_CAPACITY);
  private readonly lifetime = new Float32Array(PARTICLE_CAPACITY);
  private readonly size = new Float32Array(PARTICLE_CAPACITY);
  private readonly angle = new Float32Array(PARTICLE_CAPACITY);
  private readonly kind = new Uint8Array(PARTICLE_CAPACITY);
  private readonly colour: Colour[] = new Array<Colour>(PARTICLE_CAPACITY).fill(CYAN);
  private cursor = 0;
  private active = 0;
  private budget = 200;
  private randomState = 0x54a391d7;

  get count(): number {
    return this.active;
  }

  beginFrame(budget = 200): void {
    this.budget = Math.min(200, Math.max(0, Math.floor(budget)));
  }

  clear(): void {
    this.lifetime.fill(0);
    this.active = 0;
    this.cursor = 0;
  }

  private random(): number {
    let x = this.randomState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.randomState = x;
    return (x >>> 0) / 4294967296;
  }

  burst(
    x: number, y: number, count: number, colour: Colour, power = 1,
    direction?: number,
  ): void {
    const total = Math.min(this.budget, Math.max(0, Math.floor(count)));
    this.budget -= total;
    for (let j = 0; j < total; j++) {
      const i = this.cursor;
      this.cursor = (i + 1) % PARTICLE_CAPACITY;
      if (this.lifetime[i] === 0) this.active++;
      const a = direction === undefined
        ? this.random() * Math.PI * 2
        : direction + (this.random() - 0.5) * 1.45;
      const speed = (58 + this.random() * 278) * power;
      const kind = j === 0 && total >= 8 ? Shape.Ring
        : j % 7 === 3 ? Shape.Smoke
        : j % 4 === 2 ? Shape.Shard : Shape.Spark;
      this.kind[i] = kind;
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = kind === Shape.Ring ? 0 : Math.cos(a) * speed;
      this.vy[i] = kind === Shape.Ring ? 0 : Math.sin(a) * speed;
      this.angle[i] = a;
      this.age[i] = 0;
      this.lifetime[i] = 0.22 + this.random() * 0.49;
      this.size[i] = (1.6 + this.random() * 2.4) * Math.sqrt(power);
      this.colour[i] = colour;
    }
  }

  advance(dt: number): void {
    if (!this.active) return;
    const drag = Math.exp(-3.3 * dt);
    for (let i = 0; i < PARTICLE_CAPACITY; i++) {
      if (this.lifetime[i] <= 0) continue;
      this.age[i] += dt;
      if (this.age[i] >= this.lifetime[i]) {
        this.lifetime[i] = 0;
        this.active--;
        continue;
      }
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.vx[i] *= drag;
      this.vy[i] *= drag;
      if (this.kind[i] === Shape.Shard) this.angle[i] += dt * 8;
    }
  }

  draw(batch: Batch): void {
    if (!this.active) return;
    for (let i = 0; i < PARTICLE_CAPACITY; i++) {
      if (this.lifetime[i] <= 0) continue;
      const f = this.age[i] / this.lifetime[i];
      const s = this.size[i];
      const kind = this.kind[i] as Shape;
      let width = s;
      let height = s;
      let alpha = (1 - f) * (1 - f);
      if (kind === Shape.Spark) {
        width += Math.hypot(this.vx[i], this.vy[i]) * 0.026;
        height *= 0.54;
      } else if (kind === Shape.Smoke) {
        width = height = s * (4 + 7 * f);
        alpha *= 0.21;
      } else if (kind === Shape.Ring) {
        width = height = s * (3 + 23 * f);
        alpha *= 0.74;
      } else {
        width = height = s * 1.55;
      }
      batch.push(
        kind, this.x[i], this.y[i], width, height, this.colour[i],
        this.angle[i], alpha, 0.32, 1,
      );
    }
  }
}
