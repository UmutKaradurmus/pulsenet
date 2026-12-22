const MAX_FRAME = 0.1;
const MAX_STEPS = 5;

/** Fixed-step accumulator. `step` returns false to stop early (phase change). */
export class Accumulator {
  private acc = 0;
  constructor(private readonly stepSize: number) {}

  /** Returns the interpolation factor 0..1 for rendering. */
  advance(dt: number, step: () => boolean): number {
    this.acc += Math.min(Math.max(dt, 0), MAX_FRAME);
    let n = 0;
    // The epsilon keeps 60 Hz displays at exactly one step per frame despite rounding.
    while (this.acc >= this.stepSize - 1e-6) {
      if (n++ === MAX_STEPS) { this.acc = 0; break; }
      this.acc = Math.max(0, this.acc - this.stepSize);
      if (!step()) { this.acc = 0; break; }
    }
    return Math.min(1, this.acc / this.stepSize);
  }

  reset(): void { this.acc = 0; }
}

/** Slow motion after a boss kill: a full stop, then a slow recovery. Runs on real time. */
export class HitStop {
  private left = 0;
  trigger(): void { this.left = 0.62; }
  clear(): void { this.left = 0; }
  /** Scales a frame's duration. */
  scale(dt: number): number {
    if (this.left <= 0) return dt;
    const factor = this.left > 0.5 ? 0 : 0.3;
    this.left -= dt;
    return dt * factor;
  }
}
