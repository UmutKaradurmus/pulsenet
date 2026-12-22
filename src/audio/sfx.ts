import type { GameEvent } from '../core/types';
import type { GameAudio } from '../contracts';
import { midi, panFor, type Voices, type Wave } from './voices';
import type { Music } from './music';

const pentatonic = [0, 3, 5, 7, 10] as const;
const levelNotes = [62, 65, 69, 74, 77] as const;
const firewallNotes = [62, 65, 69] as const;
const victoryNotes = [62, 65, 69, 72, 74, 81] as const;

type EventType = GameEvent['type'];
type UiSound = Parameters<GameAudio['ui']>[0];

export function killNote(combo: number): number {
  const step = Math.min(12, Math.max(0, Math.floor(combo) - 1));
  return 50 + pentatonic[step % 5] + 12 * Math.floor(step / 5);
}

export function minimumInterval(type: EventType): number {
  switch (type) {
    case 'shoot': return 1 / 12;
    case 'virus_killed': return 0.03;
    case 'hit': return 0.05;
    case 'link_zap': return 0.08;
    case 'bit_collected': return 0.025;
    case 'heal': return 0.08;
    case 'explosion': return 0.035;
    case 'node_reclaimed': return 0.06;
    default: return 0;
  }
}

export class Sfx {
  private readonly last = new Map<EventType, number>();
  private combo = 0;
  private lastKill = -Infinity;

  constructor(
    private readonly voices: Voices,
    private readonly bus: GainNode,
    private readonly music: Music,
  ) {}

  private tone(
    wave: Wave,
    time: number,
    duration: number,
    start: number,
    end: number,
    volume: number,
    pan = 0,
    cutoff = 10000,
    endCutoff = cutoff,
  ): void {
    this.voices.play(this.bus, wave, time, duration, start, end, volume, pan, cutoff, endCutoff);
  }

  private notes(notes: readonly number[], time: number, spacing: number, volume: number): void {
    for (let i = 0; i < notes.length; i++) {
      const hz = midi(notes[i]);
      this.tone('triangle', time + i * spacing, 0.38, hz, hz, volume, (i % 3 - 1) * 0.15);
    }
  }

  ui(sound: UiSound): void {
    const now = this.voices.context.currentTime;
    switch (sound) {
      case 'hover':
        this.tone('sine', now, 0.055, 650, 780, 0.055);
        break;
      case 'click':
        this.tone('triangle', now, 0.09, 760, 410, 0.1);
        break;
      case 'pick':
        this.tone('sine', now, 0.18, 587, 880, 0.15);
        this.tone('triangle', now + 0.055, 0.24, 880, 1175, 0.09);
        break;
    }
  }

  consume(event: GameEvent): void {
    const time = this.voices.context.currentTime;
    const type = event.type;
    if (type === 'virus_killed') {
      this.combo = time - this.lastKill >= 3 ? 1 : this.combo + 1;
      this.lastKill = time;
    } else if (type === 'pulse_died' || type === 'gameover' || type === 'victory'
      || (event.type === 'wave_start' && event.index === 1)) {
      this.combo = 0;
      this.lastKill = -Infinity;
    }

    const interval = minimumInterval(type);
    if (interval > 0) {
      if (time - (this.last.get(type) ?? -Infinity) < interval) return;
      this.last.set(type, time);
    }

    const pan = 'x' in event ? panFor(event.x) : 0;

    switch (event.type) {
      case 'heal':
        this.tone('sine', time, 0.24, 392, 440, 0.075, pan);
        this.tone('sine', time + 0.11, 0.32, 523, 587, 0.085, pan);
        break;
      case 'explosion':
        this.tone('sine', time, 0.54, 155, 29, 0.39, pan);
        this.tone('noise', time, 0.37, 1, 1, 0.27, pan, 5400, 110);
        break;
      case 'node_hijacked':
        this.tone('square', time, 0.085, 988, 660, 0.11, -0.15, 3200, 1400);
        this.tone('noise', time + 0.055, 0.08, 1, 1, 0.1, 0.15, 5000, 700);
        this.tone('square', time + 0.105, 0.11, 494, 247, 0.12, 0.15, 1800, 480);
        this.tone('sawtooth', time + 0.22, 0.2, 247, 82, 0.09, 0, 1100, 220);
        break;
      case 'node_reclaimed':
        this.tone('triangle', time, 0.3, 587, 587, event.byPlayer ? 0.16 : 0.07);
        this.tone('sine', time + 0.045, 0.36, 880.5, 880.5, event.byPlayer ? 0.17 : 0.08);
        break;
      case 'shoot':
        this.tone('triangle', time, 0.075, 900, 500, 10 ** (-18 / 20), pan, 4200, 1100);
        break;
      case 'hit':
        this.tone('noise', time, 0.048, 1, 1, event.crit ? 0.14 : 0.075, pan, 3600, 550);
        if (event.crit) this.tone('triangle', time, 0.085, 1250, 540, 0.09, pan);
        break;
      case 'virus_killed': {
        const hz = midi(killNote(this.combo));
        this.tone('triangle', time, 0.16, hz, hz * 1.5, 0.14, pan, 3400, 1400);
        if (event.elite || event.kind.startsWith('boss_')) {
          this.tone('noise', time, 0.34, 1, 1, 0.25, pan, 3200, 100);
          this.tone('sine', time, 0.42, 145, 36, 0.32, pan);
        }
        break;
      }
      case 'virus_spawned':
        if (event.kind.startsWith('boss_')) {
          this.tone('sawtooth', time, 0.85, 65, 98, 0.17, pan, 180, 1200);
        }
        break;
      case 'link_created':
        this.tone('sine', time, 0.23, 440, 440, 0.16);
        this.tone('triangle', time + 0.075, 0.27, 660, 660, 0.14);
        break;
      case 'link_broken':
        this.tone('noise', time, 0.14, 1, 1, 0.19, pan, 7200, 500);
        this.tone('sawtooth', time, 0.24, 510, 90, 0.1, pan, 2200, 250);
        break;
      case 'link_zap':
        this.tone('square', time, 0.065, 740, 180, 0.045, pan, 1900, 480);
        break;
      case 'chain':
        this.tone('noise', time, 0.13, 1, 1, 0.13,
          panFor(event.points[0] ?? 0), 800, 8000);
        break;
      case 'tether_start':
        this.tone('sine', time, 0.12, 330, 495, 0.095);
        break;
      case 'tether_snap':
        this.tone('triangle', time, 0.1, 520, 220, 0.08, pan);
        break;
      case 'firewall_formed':
        this.notes(firewallNotes, time, 0, 0.14);
        break;
      case 'node_offline':
        this.tone('triangle', time, 0.42, 330, 82, 0.17);
        break;
      case 'node_online':
        this.tone('sine', time, 0.3, 220, 660, 0.13);
        break;
      case 'core_hit':
        this.tone('sine', time, 0.32, 60, 60, event.amount > 0 ? 0.42 : 0.2);
        this.tone('noise', time, 0.12, 1, 1, 0.15, 0, 1100, 130);
        break;
      case 'pulse_hit':
        this.tone('sawtooth', time, 0.15, 220, 65, 0.14, 0, 1600, 250);
        break;
      case 'pulse_died':
        this.tone('triangle', time, 0.7, 440, 55, 0.22, pan);
        this.tone('noise', time, 0.45, 1, 1, 0.18, pan, 5000, 180);
        break;
      case 'pulse_respawned':
        this.tone('sine', time, 0.38, 220, 880, 0.16);
        break;
      case 'dash':
        this.tone('noise', time, 0.2, 1, 1, 0.17, pan, 5500, 280);
        this.tone('sine', time, 0.16, 370, 95, 0.12, pan);
        break;
      case 'overload':
        this.music.duck();
        this.tone('sine', time, 0.85, 150, 28, 0.5, pan);
        this.tone('noise', time, 0.68, 1, 1, 0.3, pan, 7000, 90);
        break;
      case 'overload_ready':
        this.tone('triangle', time, 0.28, 587, 880, 0.14);
        this.tone('sine', time + 0.12, 0.3, 1175, 1175, 0.12);
        break;
      case 'level_up':
        this.notes(levelNotes, time, 0.075, 0.16);
        break;
      case 'upgrade_taken':
        this.ui('pick');
        break;
      case 'wave_start':
        this.music.setBoss(event.isBoss);
        this.tone('triangle', time, 0.4, event.isBoss ? 98 : 196, 294, 0.14);
        break;
      case 'wave_cleared':
        this.music.setBoss(false);
        this.notes(firewallNotes, time, 0.085, 0.11);
        break;
      case 'telegraph': {
        const duration = Math.max(0, event.duration);
        const tick = Math.min(0.1, duration * 0.22);
        this.tone('square', time, tick, 740, 740, 0.09, pan, 2400);
        if (event.kind === 'bomber') {
          this.tone('square', time + duration * 0.36, tick * 0.7, 880, 880, 0.08, pan, 2600);
          this.tone('square', time + duration * 0.85, tick * 0.55, 1175, 1175, 0.11, pan, 3000);
        }
        this.tone('square', time + duration * 0.65, tick, 988, 988, 0.1, pan, 2800);
        break;
      }
      case 'boss_phase':
        this.tone('sawtooth', time, 0.65, 82, 164, 0.18, 0, 250, 1800);
        break;
      case 'gameover':
        this.music.setBoss(false);
        this.tone('triangle', time, 1.1, 294, 49, 0.24);
        this.tone('sine', time, 1.2, 147, 36, 0.22);
        break;
      case 'victory':
        this.music.setBoss(false);
        this.notes(victoryNotes, time, 0.11, 0.17);
        break;
    }
  }
}
