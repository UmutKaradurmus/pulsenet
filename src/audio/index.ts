import type { GameAudio } from '../contracts';
import { Music } from './music';
import { Sfx } from './sfx';
import { Voices } from './voices';

export interface AudioHost {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
  setInterval: Window['setInterval'];
  clearInterval: Window['clearInterval'];
  setTimeout: Window['setTimeout'];
  clearTimeout: Window['clearTimeout'];
  addEventListener: Window['addEventListener'];
  removeEventListener: Window['removeEventListener'];
}

interface Graph {
  context: AudioContext;
  master: GainNode;
  effects: GainNode;
  musicBus: GainNode;
  compressor: DynamicsCompressorNode;
  voices: Voices;
  music: Music;
  sfx: Sfx;
}

/** Browsers disagree on which of these count as user activation; for touch it is the release, not the press. */
const GESTURES = ['pointerdown', 'pointerup', 'click', 'keydown'] as const;

function close(context: AudioContext): void {
  try {
    void context.close().catch(() => undefined);
  } catch {
    // Some older implementations throw synchronously after closure.
  }
}

function createGraph(context: AudioContext, host: AudioHost, muted: boolean): Graph {
  const master = context.createGain();
  const effects = context.createGain();
  const musicBus = context.createGain();
  const compressor = context.createDynamicsCompressor();

  master.gain.value = muted ? 0 : 1;
  effects.gain.value = 0.8;
  musicBus.gain.value = 0.35;
  compressor.threshold.value = -14;
  compressor.ratio.value = 4;

  effects.connect(master);
  musicBus.connect(master);
  master.connect(compressor);
  compressor.connect(context.destination);

  const voices = new Voices(context);
  const music = new Music(voices, musicBus, host as Window);
  const sfx = new Sfx(voices, effects, music);
  return { context, master, effects, musicBus, compressor, voices, music, sfx };
}

export function createAudio(
  host: AudioHost | undefined = typeof window === 'undefined' ? undefined : window,
): GameAudio {
  let graph: Graph | undefined;
  let muted = false;
  let suspended = false;
  let destroyed = false;
  let available = false;
  let intensity = 0;
  let boss = false;
  let generation = 0;
  let muteTimer: number | undefined;

  function clearMuteTimer(): void {
    if (muteTimer !== undefined) host?.clearTimeout(muteTimer);
    muteTimer = undefined;
  }

  function suspendContext(): void {
    const current = graph;
    if (!current) return;
    current.music.stop();
    available = false;
    generation++;
    try {
      void current.context.suspend().catch(() => undefined);
    } catch {
      // A closed or interrupted context may reject lifecycle calls.
    }
  }

  function ramp(value: number): void {
    if (!graph) return;
    const gain = graph.master.gain;
    const now = graph.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(value, now + 0.02);
  }

  function start(): void {
    const current = graph;
    // No early return while a resume is pending: a request made outside a user activation (touch pointerdown)
    // never settles, and only a new one from a real activation starts the sound.
    if (!current || destroyed || muted || suspended) return;
    if (current.context.state === 'closed') return;

    function running(): void {
      if (destroyed || muted || suspended || current !== graph) return;
      if (current?.context.state !== 'running') return;
      available = true;
      current.music.start();
    }

    if (current.context.state === 'running') {
      running();
      return;
    }

    const request = ++generation;
    available = false;
    try {
      void current.context.resume().then(() => {
        if (request !== generation) return;
        running();
      }).catch(() => {
        if (request !== generation) return;
        available = false;
        current.music.stop();
      });
    } catch {
      available = false;
    }
  }

  function stateChanged(): void {
    if (!graph || destroyed) return;
    if (graph.context.state !== 'running') {
      available = false;
      graph.music.stop();
      if (String(graph.context.state) === 'interrupted') {
        generation++;
      }
    } else if (muted || suspended) {
      if (muteTimer === undefined) suspendContext();
    } else {
      available = true;
      graph.music.start();
    }
  }

  function retryGesture(): void {
    if (!graph || muted || suspended || destroyed) return;
    if (graph.context.state !== 'running') start();
  }

  function unlock(): void {
    if (!host || destroyed) return;
    if (!graph) {
      const Constructor = host.AudioContext ?? host.webkitAudioContext;
      if (!Constructor) return;
      let context: AudioContext | undefined;
      try {
        context = new Constructor();
        graph = createGraph(context, host, muted || suspended);
        graph.music.setIntensity(intensity);
        graph.music.setBoss(boss);
        graph.context.addEventListener('statechange', stateChanged);
        for (const type of GESTURES) host.addEventListener(type, retryGesture, true);
      } catch {
        if (context) close(context);
        graph = undefined;
        return;
      }
    }

    if (muted || suspended) {
      suspendContext();
      return;
    }
    start();
  }

  function audible(): boolean {
    return available && !destroyed && !muted && !suspended
      && graph?.context.state === 'running';
  }

  return {
    unlock,

    consume(events): void {
      if (destroyed) return;
      for (let i = 0; i < events.length; i++) {
        const event = events[i];
        if (event.type === 'wave_start') {
          boss = event.isBoss;
          graph?.music.setBoss(boss);
        } else if (event.type === 'wave_cleared'
          || event.type === 'gameover' || event.type === 'victory') {
          boss = false;
          graph?.music.setBoss(false);
        }
        if (audible()) graph?.sfx.consume(event);
      }
    },

    setIntensity(value): void {
      if (destroyed) return;
      intensity = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
      graph?.music.setIntensity(intensity);
    },

    setMuted(value): void {
      if (destroyed || muted === value) return;
      muted = value;
      clearMuteTimer();
      if (!graph || !host) return;
      ramp(value ? 0 : 1);

      if (muted) {
        graph.music.stop();
        available = false;
        generation++;
        muteTimer = host.setTimeout(() => {
          muteTimer = undefined;
          if (muted && !destroyed) suspendContext();
        }, 20);
      } else if (!suspended) {
        start();
      }
    },

    get muted(): boolean {
      return muted;
    },

    suspend(): void {
      if (destroyed || suspended) return;
      suspended = true;
      clearMuteTimer();
      suspendContext();
    },

    resume(): void {
      if (destroyed) return;
      suspended = false;
      if (!muted) {
        ramp(1);
        start();
      }
    },

    ui(sound): void {
      if (audible()) graph?.sfx.ui(sound);
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      available = false;
      generation++;
      clearMuteTimer();
      for (const type of GESTURES) host?.removeEventListener(type, retryGesture, true);

      const current = graph;
      graph = undefined;
      if (!current) return;
      current.context.removeEventListener('statechange', stateChanged);
      current.music.stop();
      current.voices.destroy();
      current.effects.disconnect();
      current.musicBus.disconnect();
      current.master.disconnect();
      current.compressor.disconnect();
      close(current.context);
    },
  };
}
