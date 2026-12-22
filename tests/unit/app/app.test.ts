import { describe, expect, it, vi } from 'vitest';
import { createEmbed, parseEmbedMessage } from '../../../src/app/embed';
import { Accumulator, HitStop } from '../../../src/app/loop';
import { parseParams } from '../../../src/app/params';
import { QualityController } from '../../../src/app/quality';
import { createStore } from '../../../src/app/storage';

describe('params', () => {
  it('honours seed only in test mode and validates everything', () => {
    expect(parseParams('?seed=5').seed).toBeNull();
    expect(parseParams('?test=1&seed=5')).toEqual({ test: true, seed: 5, quality: null, lang: null });
    expect(parseParams('?test=1&seed=99999999999').seed).toBeNull();
    expect(parseParams('?test=1&seed=-1').seed).toBeNull();
    expect(parseParams('?test=true').test).toBe(false);
    expect(parseParams('?test=1&quality=0').quality).toBe(0);
    expect(parseParams('?quality=0').quality).toBeNull();
    expect(parseParams('?test=1&quality=9').quality).toBeNull();
    expect(parseParams('?lang=tr').lang).toBe('tr');
    expect(parseParams('?lang=<b>').lang).toBeNull();
  });
});

describe('storage', () => {
  it('survives storage that throws on access', () => {
    const s = createStore(() => { throw new Error('denied'); });
    expect(s.getBest()).toEqual({ score: 0, wave: 0 });
    s.setBest({ score: 10, wave: 2 });
    s.setMuted(true);
    expect(s.getBest()).toEqual({ score: 10, wave: 2 });
    expect(s.getMuted()).toBe(true);
  });

  it('rejects corrupt values', () => {
    for (const raw of ['x', 'null', '[]', '{"score":-1,"wave":1}', '{"score":"9","wave":1}', '{"score":1e999,"wave":1}', '{"score":1.5,"wave":1}']) {
      expect(createStore(() => ({ getItem: () => raw, setItem() {} })).getBest()).toEqual({ score: 0, wave: 0 });
    }
  });
});

describe('embed', () => {
  it('accepts exactly the contract', () => {
    expect(parseEmbedMessage({ target: 'pulsenet', type: 'pause' })).toEqual({ target: 'pulsenet', type: 'pause' });
    expect(parseEmbedMessage({ target: 'pulsenet', type: 'mute', muted: true })).not.toBeNull();
    for (const bad of [null, 'pause', 1, [], {}, { type: 'pause' }, { target: 'other', type: 'pause' }, { target: 'pulsenet', type: 'quit' },
      { target: 'pulsenet', type: 'mute' }, { target: 'pulsenet', type: 'mute', muted: 'yes' }]) expect(parseEmbedMessage(bad)).toBeNull();
  });

  it('listens only to the direct parent and is inert at top level', () => {
    let handler: ((e: MessageEvent) => void) | undefined;
    const parent = { postMessage: vi.fn() };
    const win = { parent, addEventListener: (_: string, cb: (e: MessageEvent) => void) => { handler = cb; } };
    const got = vi.fn();
    const post = createEmbed(win, got, new AbortController().signal);
    const data = { target: 'pulsenet', type: 'pause' };
    handler!({ source: {}, data } as unknown as MessageEvent);
    expect(got).not.toHaveBeenCalled();
    handler!({ source: parent, data } as unknown as MessageEvent);
    expect(got).toHaveBeenCalledTimes(1);
    post({ source: 'pulsenet', type: 'ready' });
    expect(parent.postMessage).toHaveBeenCalledWith({ source: 'pulsenet', type: 'ready' }, '*');

    const top = { parent: null as unknown, addEventListener: vi.fn() };
    top.parent = top;
    createEmbed(top, got, new AbortController().signal)({ source: 'pulsenet', type: 'ready' });
    expect(top.addEventListener).not.toHaveBeenCalled();
  });
});

describe('loop', () => {
  it('runs one step per 60 Hz frame and two per 30 Hz frame', () => {
    const a = new Accumulator(1 / 60);
    let n = 0;
    for (let i = 0; i < 600; i++) a.advance(1 / 60, () => { n++; return true; });
    expect(n).toBe(600);
    for (let i = 0; i < 300; i++) a.advance(1 / 30, () => { n++; return true; });
    expect(n).toBe(1200);
  });

  it('caps the catch-up and stops when told to', () => {
    const a = new Accumulator(1 / 60);
    let n = 0;
    a.advance(10, () => { n++; return true; });
    expect(n).toBe(5);
    n = 0;
    expect(a.advance(0.05, () => { n++; return false; })).toBe(0);
    expect(n).toBe(1);
  });

  it('hit-stop freezes, slows, then ends', () => {
    const h = new HitStop();
    expect(h.scale(0.016)).toBe(0.016);
    h.trigger();
    expect(h.scale(0.016)).toBe(0);
    for (let i = 0; i < 10; i++) h.scale(0.016);
    expect(h.scale(0.016)).toBeCloseTo(0.0048);
    for (let i = 0; i < 40; i++) h.scale(0.016);
    expect(h.scale(0.016)).toBe(0.016);
  });
});

describe('quality', () => {
  const run = (q: QualityController, dt: number, seconds: number) => { for (let t = 0; t < seconds; t += dt) q.frame(dt); };

  it('drops under slow frames and recovers', () => {
    const q = new QualityController(2);
    run(q, 0.025, 4.2);
    expect(q.level).toBe(1);
    run(q, 0.010, 20);
    expect(q.level).toBe(2);
  });

  it('backs off instead of oscillating', () => {
    const q = new QualityController(2);
    let changes = 0;
    // A device that is fast at level 1 and slow at level 2.
    for (let t = 0; t < 180;) { const dt = q.level === 2 ? 0.024 : 0.012; t += dt; if (q.frame(dt)) changes++; }
    expect(changes).toBeLessThan(12);
  });

  it('gives up when lowering does not help (30 Hz display)', () => {
    const q = new QualityController(2);
    run(q, 1 / 30, 60);
    expect(q.level).toBe(2);
  });

  it('ignores hitches', () => {
    const q = new QualityController(2);
    for (let i = 0; i < 500; i++) q.frame(0.5);
    expect(q.level).toBe(2);
  });
});
