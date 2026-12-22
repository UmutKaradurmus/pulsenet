import { Batch, Shape } from './batch';
import { CYAN } from './palette';

const LENGTH = 24;

export class Trails {
  private readonly x = new Float32Array(LENGTH);
  private readonly y = new Float32Array(LENGTH);
  private head = 0;
  private count = 0;
  private elapsed = 0;

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.elapsed = 0;
  }

  sample(x: number, y: number, dt: number): void {
    this.elapsed += dt;
    if (this.count > 0) {
      const previous = (this.head + LENGTH - 1) % LENGTH;
      const distance = Math.hypot(x - this.x[previous], y - this.y[previous]);
      if (distance > 180) this.clear();
      else if (this.elapsed < 1 / 90) return;
    }
    this.elapsed %= 1 / 90;
    this.x[this.head] = x;
    this.y[this.head] = y;
    this.head = (this.head + 1) % LENGTH;
    this.count = Math.min(LENGTH, this.count + 1);
  }

  draw(batch: Batch, scale: number, dash: boolean): void {
    for (let i = this.count - 1; i > 0; i--) {
      const older = (this.head - 1 - i + LENGTH) % LENGTH;
      const newer = (older + 1) % LENGTH;
      const fraction = 1 - i / LENGTH;
      const dx = this.x[older] - this.x[newer];
      const dy = this.y[older] - this.y[newer];
      if (dx * dx + dy * dy < 0.09) continue;
      batch.line(
        Shape.Thread, this.x[older], this.y[older], this.x[newer], this.y[newer],
        (dash ? 10 : 6.5) * fraction * scale, CYAN,
        fraction * fraction * (dash ? 0.7 : 0.42), 0.24,
      );
    }
  }
}
