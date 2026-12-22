import { midi, type Voices } from './voices';

export const STEP_TIME = 60 / 112 / 4;
export const LOOKAHEAD = 0.12;

const normalRoots = [38, 34, 41, 36] as const;
const bossRoots = [38, 39] as const;
const arp = [0, 1, 2, 1, 3, 2, 1, 2] as const;
const bass = [0, 3, 6, 8, 11, 14] as const;
const kick = [0, 4, 8, 10, 12] as const;
const major = [0, 4, 7, 12] as const;
const minor = [0, 3, 7, 12] as const;

export function barRoot(bar: number, boss: boolean): number {
  const roots = boss ? bossRoots : normalRoots;
  return roots[bar % roots.length];
}

export function layerCount(intensity: number): number {
  return Number(intensity > 0.15)
    + Number(intensity > 0.3)
    + Number(intensity > 0.45)
    + Number(intensity > 0.6)
    + Number(intensity > 0.8);
}

export function nextScheduleTime(next: number, now: number): number {
  return next < now ? now : next;
}

export class Music {
  private timer: number | null = null;
  private next = 0;
  private step = 0;
  private bar = 0;
  private target = 0;
  private intensity = 0;
  private layers = 0;
  private boss = false;
  private pendingBoss = false;
  private lastTick = 0;

  constructor(
    private readonly voices: Voices,
    private readonly bus: GainNode,
    private readonly host: Window,
  ) {}

  setIntensity(value: number): void {
    this.target = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  }

  setBoss(on: boolean): void {
    this.pendingBoss = on;
  }

  duck(): void {
    const now = this.voices.context.currentTime;
    const gain = this.bus.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(0.085, now + 0.025);
    gain.exponentialRampToValueAtTime(0.35, now + 0.65);
  }

  private schedule(time: number): void {
    const step = this.step;
    if (step === 0) {
      this.layers = layerCount(this.intensity);
      if (this.boss !== this.pendingBoss) {
        this.boss = this.pendingBoss;
        this.bar = 0;
      }
    }

    const root = barRoot(this.bar, this.boss);
    const chord = root === 38 ? minor : major;
    const voices = this.voices;
    const bus = this.bus;

    if (step === 0) {
      for (let i = 0; i < 3; i++) {
        const hz = midi(root + 12 + chord[i]);
        voices.play(bus, 'triangle', time, STEP_TIME * 16, hz, hz, 0.105,
          (i - 1) * 0.32, 1300, 550, 0.18);
      }
      const sub = midi(root - 12);
      voices.play(bus, 'sine', time, STEP_TIME * 15.5, sub, sub, 0.22, 0, 280, 180, 0.04);
    }

    if (this.layers >= 1 && bass.includes(step as typeof bass[number])) {
      const hz = midi(root + (step === 14 ? 7 : 0));
      voices.play(bus, 'sawtooth', time, 0.19, hz, hz, 0.095, 0, 780, 130);
    }

    if (this.layers >= 2 && step % 2 === 1) {
      voices.play(bus, 'noise', time, 0.045, 1, 1, 0.04, 0.22, 11000, 3500);
    }

    if (this.layers >= 3 && kick.includes(step as typeof kick[number])) {
      voices.play(bus, 'sine', time, 0.21, 145, 38, 0.32, 0, 650, 150, 0.002);
    }

    if (this.layers >= 4) {
      const hz = midi(root + 24 + chord[arp[step % arp.length]]);
      const cutoff = 900 + 5200 * this.intensity;
      voices.play(bus, 'triangle', time, 0.145, hz, hz, 0.085,
        step % 2 ? 0.22 : -0.22, cutoff, 800);
    }

    if (this.layers >= 5 && (step === 2 || step === 7 || step === 12)) {
      const note = root + 24 + chord[step === 7 ? 1 : 2] + (this.boss ? 12 : 0);
      const hz = midi(note);
      voices.play(bus, 'sawtooth', time, 0.26, hz, hz, this.boss ? 0.095 : 0.07,
        -0.12, 3300, 650, 0.012);
    }

    this.step = (step + 1) % 16;
    if (this.step === 0) this.bar++;
  }

  private readonly tick = (): void => {
    const ctx = this.voices.context;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const elapsed = Math.max(0, now - this.lastTick);
    this.lastTick = now;
    this.intensity += (this.target - this.intensity) * (1 - Math.exp(-elapsed * 3));
    this.next = nextScheduleTime(this.next, now);

    while (this.next < now + LOOKAHEAD) {
      this.schedule(this.next);
      this.next += STEP_TIME;
    }
  };

  start(): void {
    if (this.timer !== null) return;
    this.lastTick = this.voices.context.currentTime;
    this.tick();
    this.timer = this.host.setInterval(this.tick, 25);
  }

  stop(): void {
    if (this.timer === null) return;
    this.host.clearInterval(this.timer);
    this.timer = null;
  }
}
