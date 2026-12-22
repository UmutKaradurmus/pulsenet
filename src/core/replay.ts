import { TAU } from './config';
import { cos, sin } from './math';
import { chooseUpgrade } from './upgrades';
import { continueEndless } from './waves';
import { createWorld } from './state';
import { stepWorld } from './step';
import type { InputFrame, MutatorId, World } from './types';

/**
 * A run is a seed plus the player's inputs, so replaying them reproduces the score exactly.
 *
 * Byte stream, one record after another:
 *   frames   [mag | dash << 4 | overload << 5] [angle 0..255] [count: LEB128]
 *   upgrade  [0x40 | offer index]
 *   endless  [0x80]
 *
 * Bump RULES_VERSION with every change that can alter the outcome of a run: older recordings no longer replay.
 */
export const RULES_VERSION = 2;

/** Longest run a verifier has to accept: one hour. Clients do not offer longer ones for submission. */
export const MAX_REPLAY_STEPS = 60 * 60 * 60;

const DASH = 0x10;
const OVERLOAD = 0x20;
const CHOOSE = 0x40;
const ENDLESS = 0x80;
const MAGNITUDES = 15;
const ANGLES = 256;

const unitX = Array.from({ length: ANGLES }, (_, i) => cos(i * TAU / ANGLES));
const unitY = Array.from({ length: ANGLES }, (_, i) => sin(i * TAU / ANGLES));

function decode(head: number, angle: number, out: InputFrame): void {
  const mag = (head & MAGNITUDES) / MAGNITUDES;
  out.moveX = unitX[angle]! * mag;
  out.moveY = unitY[angle]! * mag;
  out.dash = (head & DASH) !== 0;
  out.overload = (head & OVERLOAD) !== 0;
}

export class Recorder {
  private bytes = new Uint8Array(4096);
  private length = 0;
  private head = -1;
  private angle = 0;
  private count = 0;

  /** Rounds the input to what the recording can store. The simulation must be stepped with exactly this result. */
  frame(input: InputFrame): InputFrame {
    const mag = Math.round(Math.min(1, Math.sqrt(input.moveX * input.moveX + input.moveY * input.moveY)) * MAGNITUDES);
    const angle = mag ? (Math.round(Math.atan2(input.moveY, input.moveX) / TAU * ANGLES) + ANGLES) % ANGLES : 0;
    const head = mag | (input.dash ? DASH : 0) | (input.overload ? OVERLOAD : 0);
    if (head !== this.head || angle !== this.angle) {
      this.flush();
      this.head = head;
      this.angle = angle;
    }
    this.count++;
    decode(head, angle, input);
    return input;
  }

  choose(index: number): void { this.flush(); this.push(CHOOSE | index); }
  endless(): void { this.flush(); this.push(ENDLESS); }

  finish(): Uint8Array {
    this.flush();
    return this.bytes.slice(0, this.length);
  }

  private flush(): void {
    if (this.count === 0) return;
    this.push(this.head);
    this.push(this.angle);
    let n = this.count;
    while (n > 127) { this.push((n & 127) | 128); n >>>= 7; }
    this.push(n);
    this.count = 0;
    this.head = -1;
  }

  private push(byte: number): void {
    if (this.length === this.bytes.length) {
      const grown = new Uint8Array(this.length * 2);
      grown.set(this.bytes);
      this.bytes = grown;
    }
    this.bytes[this.length++] = byte;
  }
}

export interface ReplayResult {
  score: number;
  wave: number;
  won: boolean;
  /** Simulated seconds. */
  time: number;
  level: number;
  kills: number;
}

/**
 * Runs a recording to its end. Returns null when it is malformed, too long or does not end in a finished run.
 * `cancelled` is asked every few simulated seconds, so that a server can enforce a time budget.
 */
export function replay(
  seed: number, mutator: MutatorId | null, data: Uint8Array, maxSteps: number, cancelled?: () => boolean,
): ReplayResult | null {
  const w: World = createWorld(seed, mutator);
  const input: InputFrame = { moveX: 0, moveY: 0, dash: false, overload: false };
  let steps = 0;
  let simulated = 0;
  let won = false;
  let i = 0;
  while (i < data.length) {
    const head = data[i++]!;
    if (head === ENDLESS) {
      if (w.phase !== 'victory') return null;
      continueEndless(w);
      continue;
    }
    if (head & CHOOSE) {
      const index = head & ~CHOOSE;
      if (w.phase !== 'levelup' || index >= w.offers.length) return null;
      chooseUpgrade(w, index);
      continue;
    }
    if (head & ENDLESS || i >= data.length) return null;
    const angle = data[i++]!;
    let count = 0;
    let shift = 0;
    for (;;) {
      if (i >= data.length || shift > 21) return null;
      const b = data[i++]!;
      count |= (b & 127) << shift;
      if (b < 128) break;
      shift += 7;
    }
    steps += count;
    if (count === 0 || steps > maxSteps) return null;
    decode(head, angle, input);
    for (let n = 0; n < count; n++) {
      if (w.phase !== 'playing') return null;
      if (++simulated % 300 === 0 && cancelled?.()) return null;
      stepWorld(w, input);
      w.events.length = 0;
    }
    if (w.phase === 'victory') won = true;
  }
  if (w.phase !== 'gameover' && w.phase !== 'victory') return null;
  return { score: w.score, wave: w.wave.index, won, time: w.time, level: w.level, kills: w.kills };
}

/** Everyone gets the same seed and rule on the same UTC day. `day` is YYYY-MM-DD. */
export function dailySeed(day: string): number {
  let h = 0x811c9dc5;
  for (const c of `pulsenet:${day}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 0;
}

export function dailyMutator(day: string): MutatorId {
  return MUTATORS[dailySeed(`${day}#rule`) % MUTATORS.length]!;
}

export const MUTATORS: readonly MutatorId[] = ['swarm', 'glass', 'brittle', 'overclock', 'blackout'];
