import type { Quality } from '../contracts';

const WINDOW = 60;
const SLOW = 0.020;
const FAST = 0.014;
const FAST_FOR = 8;
const MAX_WAIT = 64;

/**
 * Chooses the render quality from measured frame times. Pure: feed it frame durations, read `level`.
 * Steps down after two slow windows; steps up after a sustained fast period, backing off when an up-step fails.
 */
export class QualityController {
  level: Quality;
  private sum = 0;
  private count = 0;
  private slowWindows = 0;
  private fastTime = 0;
  private wait = FAST_FOR;
  private grace = 1;
  private sinceUp = Infinity;
  /** Average before the last down-step, to notice that lowering quality does not help (30 Hz displays). */
  private before = 0;
  private locked = false;

  constructor(initial: Quality) { this.level = initial; }

  /** Call when play starts or resumes: the first second is noisy. */
  restart(): void {
    this.sum = this.count = this.slowWindows = this.fastTime = 0;
    this.grace = 1;
  }

  /** Returns true when `level` changed. */
  frame(dt: number): boolean {
    if (this.locked || dt > 0.1 || dt <= 0) return false;
    if (this.grace > 0) { this.grace -= dt; return false; }
    this.sinceUp += dt;
    this.sum += dt;
    if (++this.count < WINDOW) return false;
    const avg = this.sum / this.count;
    this.sum = this.count = 0;
    return this.evaluate(avg);
  }

  private evaluate(avg: number): boolean {
    if (this.before > 0) {
      const helped = avg < this.before * 0.9;
      this.before = 0;
      if (!helped && avg > SLOW) {
        this.locked = true;
        this.level = (this.level + 1) as Quality;
        return true;
      }
    }
    if (avg > SLOW) {
      this.fastTime = 0;
      if (++this.slowWindows < 2 || this.level === 0) return false;
      if (this.sinceUp < 10) this.wait = Math.min(MAX_WAIT, this.wait * 2);
      this.slowWindows = 0;
      this.before = avg;
      this.level = (this.level - 1) as Quality;
      return true;
    }
    this.slowWindows = 0;
    this.fastTime = avg < FAST ? this.fastTime + avg * WINDOW : 0;
    if (this.fastTime < this.wait || this.level === 2) return false;
    this.fastTime = 0;
    this.sinceUp = 0;
    this.level = (this.level + 1) as Quality;
    return true;
  }
}
