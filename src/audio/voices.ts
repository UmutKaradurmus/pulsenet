export const MAX_VOICES = 24;

export function panFor(x: number): number {
  return Math.max(-1, Math.min(1, x * 0.0006));
}

export function fillNoise(samples: Float32Array): void {
  let state = 0x6d2b79f5;
  for (let i = 0; i < samples.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    samples[i] = (state >>> 0) / 2147483648 - 1;
  }
}

export function midi(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

export type Wave = OscillatorType | 'noise';

interface Voice {
  source: AudioScheduledSourceNode;
  filter: BiquadFilterNode;
  envelope: GainNode;
  panner: StereoPannerNode | null;
}

export class Voices {
  private readonly active = new Set<Voice>();
  private readonly noise: AudioBuffer;
  private closed = false;

  constructor(readonly context: AudioContext) {
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    fillNoise(this.noise.getChannelData(0));
  }

  private release(voice: Voice): void {
    if (!this.active.delete(voice)) return;
    voice.source.onended = null;
    voice.source.disconnect();
    voice.filter.disconnect();
    voice.envelope.disconnect();
    voice.panner?.disconnect();
  }

  play(
    bus: AudioNode,
    wave: Wave,
    time: number,
    duration: number,
    frequency: number,
    endFrequency: number,
    volume: number,
    pan = 0,
    cutoff = 12000,
    endCutoff = cutoff,
    attack = 0.004,
  ): boolean {
    if (this.closed || this.active.size >= MAX_VOICES || duration <= 0) return false;

    const ctx = this.context;
    const start = Math.max(time, ctx.currentTime);
    const end = start + duration;
    let source: AudioScheduledSourceNode;

    if (wave === 'noise') {
      const buffer = ctx.createBufferSource();
      buffer.buffer = this.noise;
      buffer.loop = duration > 1;
      source = buffer;
    } else {
      const osc = ctx.createOscillator();
      osc.type = wave;
      osc.frequency.setValueAtTime(frequency, start);
      if (frequency !== endFrequency) {
        osc.frequency.exponentialRampToValueAtTime(endFrequency, end);
      }
      source = osc;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(cutoff, start);
    if (cutoff !== endCutoff) {
      filter.frequency.exponentialRampToValueAtTime(endCutoff, end);
    }

    const envelope = ctx.createGain();
    const peak = start + Math.min(attack, duration * 0.35);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(volume, peak);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    envelope.gain.setValueAtTime(0, end + 0.001);

    const panner = pan !== 0 && typeof ctx.createStereoPanner === 'function'
      ? ctx.createStereoPanner()
      : null;
    source.connect(filter);
    filter.connect(envelope);
    if (panner) {
      panner.pan.value = pan;
      envelope.connect(panner);
      panner.connect(bus);
    } else {
      envelope.connect(bus);
    }

    const voice: Voice = { source, filter, envelope, panner };
    this.active.add(voice);
    source.onended = () => this.release(voice);
    try {
      source.start(start);
      source.stop(end + 0.002);
      return true;
    } catch {
      this.release(voice);
      return false;
    }
  }

  destroy(): void {
    if (this.closed) return;
    this.closed = true;
    for (const voice of this.active) {
      try {
        voice.source.stop();
      } catch {
        // The browser may already have finished this source.
      }
      this.release(voice);
    }
  }
}
