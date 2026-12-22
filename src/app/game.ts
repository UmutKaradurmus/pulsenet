import {
  MAX_REPLAY_STEPS, RULES_VERSION, Recorder, STEP, chooseUpgrade, continueEndless, createWorld, dailyMutator, dailySeed, stepWorld,
} from '../core';
import type { InputFrame, World } from '../core/types';
import type { Best, GameAudio, GameMode, Input, Lang, Quality, Renderer, Screen, Ui, UiAction, UiCallbacks } from '../contracts';
import { createRenderer } from '../render';
import { createInput } from '../input';
import { createAudio } from '../audio';
import { createUi, resolveLang } from '../ui';
import { createEmbed } from './embed';
import { Accumulator, HitStop } from './loop';
import { parseParams, randomSeed } from './params';
import { QualityController } from './quality';
import { createStore } from './storage';

/** Seconds the scene keeps running before the game over / victory panel covers it. */
const END_DELAY = 1.2;
/** Longer recordings are not offered for the leaderboard; a five minute run needs about 10 KB. */
const MAX_RECORDING = 400_000;
/** Same guard as the cards: a key held or mashed when the offer opens must not pick one. */
const OFFER_GUARD_MS = 250;
/** Repaint interval behind panels that cover a frozen scene. */
const PAUSED_FRAME = 1 / 15;

export interface Game { destroy(): void }

export function createGame(canvas: HTMLCanvasElement, root: HTMLElement): Game {
  const params = parseParams(location.search);
  const store = createStore(() => window.localStorage);
  const lifetime = new AbortController();
  const { signal } = lifetime;

  let lang: Lang = resolveLang(params.lang, store.getLang(), navigator.language);
  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = store.getReducedMotion() ?? systemMotion.matches;
  let muted = store.getMuted();
  let best = store.getBest();
  let mode: GameMode = 'classic';
  let day = utcDay();
  /** null once a run was tampered with by the test hook. */
  let recorder: Recorder | null = null;
  let hostLeaderboard = false;

  let screen: Screen = 'menu';
  let world: World | null = null;
  let renderer: Renderer | null = null;
  let manual = false;
  let god = false;
  let frameId = 0;
  let last = 0;
  let sincePaint = 0;
  let endTimer = -1;
  let endReported = false;
  let sizeDirty = true;
  let destroyed = false;
  /** Set while a pause came from the embedding page; only such a pause may be lifted by it. */
  let hostPaused = false;
  let offersAt = 0;

  const coarse = matchMedia('(pointer: coarse)').matches;
  const quality = new QualityController(params.quality ?? (coarse ? 1 : 2));
  const accumulator = new Accumulator(STEP);
  const hitStop = new HitStop();
  const audio: GameAudio = createAudio();
  audio.setMuted(muted);

  const callbacks: UiCallbacks = {
    onStart: () => start(),
    onDaily: () => startDaily(),
    onSubmitScore: () => submit(),
    onPause: () => pause(),
    onResume: () => resume(),
    onRestart: () => { if (mode === 'daily') startDaily(); else start(); },
    onQuit: () => { reportEnd(); keepBest(); world = null; setScreen('menu'); },
    onChoose: (i) => choose(i),
    onEndless: () => {
      if (!world || world.phase !== 'victory') return;
      endReported = false;
      recorder?.endless();
      continueEndless(world);
      afterPhaseChange();
    },
    onToggleMute: () => setMuted(!muted, true),
    onToggleMotion: () => {
      reducedMotion = !reducedMotion;
      store.setReducedMotion(reducedMotion);
      applyMotion();
    },
    onLang: (l) => { lang = l; store.setLang(l); ui.setLang(l); },
    onUiSound: (s) => { audio.unlock(); audio.ui(s); },
  };
  const ui: Ui = createUi(root, callbacks, { lang, muted, reducedMotion, best });
  const input: Input = createInput({ surface: canvas, ...ui.touch });
  ui.setTouch(coarse);
  let device = input.lastDevice;

  function applyMotion(): void {
    renderer?.setReducedMotion(reducedMotion);
    ui.setReducedMotion(reducedMotion);
  }

  function setMuted(m: boolean, persist: boolean): void {
    muted = m;
    if (persist) store.setMuted(m);
    audio.setMuted(m);
    ui.setMuted(m);
  }

  function setScreen(next: Screen, isRecord = false): void {
    screen = next;
    input.setEnabled(next === 'playing');
    accumulator.reset();
    hostPaused = false;
    if (next === 'paused') audio.suspend();
    else if (!document.hidden) audio.resume();
    if (next === 'playing') quality.restart();
    if (next === 'menu') {
      audio.setIntensity(0.1);
      best = store.getBest();
      ui.setDailyRule(dailyMutator(utcDay()));
    }
    if (next === 'levelup') offersAt = performance.now();
    ui.setScreen(next, world ?? undefined, best, isRecord);
    if (next === 'levelup' && world) ui.showOffers(world.offers, world.upgrades);
  }

  function start(seed = params.seed ?? randomSeed()): void { begin('classic', seed); }

  function startDaily(): void {
    const today = utcDay();
    begin('daily', dailySeed(today), today);
  }

  function begin(nextMode: GameMode, seed: number, nextDay = ''): void {
    if (!renderer) return;
    // Inside an iframe, key events only arrive once the frame has focus.
    window.focus();
    audio.unlock();
    reportEnd();
    keepBest();
    mode = nextMode;
    day = nextDay;
    best = bestSoFar();
    world = createWorld(seed, mode === 'daily' ? dailyMutator(day) : null);
    recorder = god ? null : new Recorder();
    endTimer = -1;
    endReported = false;
    hitStop.clear();
    setScreen('playing');
  }

  function pause(): void { if (screen === 'playing' && endTimer < 0) setScreen('paused'); }
  function resume(): void { if (screen === 'paused') setScreen('playing'); }

  function choose(index: number): void {
    if (screen !== 'levelup' || !world || index < 0 || index >= world.offers.length) return;
    recorder?.choose(index);
    chooseUpgrade(world, index);
    deliverEvents();
    afterPhaseChange();
  }

  /** Follow `world.phase` after anything that may have changed it. */
  function afterPhaseChange(): void {
    if (!world) return;
    if (world.phase === 'playing') { if (screen !== 'playing') setScreen('playing'); }
    else if (world.phase === 'levelup') setScreen('levelup');
    else if (endTimer < 0 && screen === 'playing') { input.setEnabled(false); endTimer = END_DELAY; }
  }

  function bestSoFar(): Best { return mode === 'daily' ? store.getDailyBest(day) : store.getBest(); }

  function canSubmit(): boolean {
    return hostLeaderboard && recorder !== null && !!world && world.score > 0 && world.time / STEP < MAX_REPLAY_STEPS;
  }

  function submit(): void {
    if (!canSubmit() || !world || !recorder) return;
    const bytes = recorder.finish();
    if (bytes.length > MAX_RECORDING) return;
    post({
      source: 'pulsenet', type: 'submit', rules: RULES_VERSION, mode, day: mode === 'daily' ? day : null,
      seed: world.seed, score: world.score, data: toBase64(bytes),
    });
  }

  /** Runs that are left early count too, or a long endless run would be lost. Returns true for a new high score. */
  function keepBest(): boolean {
    if (!world) return false;
    const isRecord = world.score > best.score;
    if (isRecord || world.wave.index > best.wave) {
      best = { score: Math.max(best.score, world.score), wave: Math.max(best.wave, world.wave.index) };
      if (mode === 'daily') store.setDailyBest(day, best);
      else store.setBest(best);
    }
    return isRecord;
  }

  function finishRun(): void {
    endTimer = -1;
    if (!world) return;
    const isRecord = keepBest();
    if (world.phase === 'gameover') reportEnd();
    ui.setSubmittable(canSubmit());
    setScreen(world.phase === 'victory' ? 'victory' : 'gameover', isRecord);
  }

  /** Tell the host page once per finished run; a victory counts when the player does not go on to endless. */
  function reportEnd(): void {
    if (endReported || !world || (world.phase !== 'gameover' && world.phase !== 'victory')) return;
    endReported = true;
    post({ source: 'pulsenet', type: 'gameover', score: world.score, wave: world.wave.index });
  }

  function deliverEvents(): void {
    if (!world || world.events.length === 0) return;
    const { events } = world;
    for (const e of events) {
      if (!manual && e.type === 'virus_killed' && e.kind.startsWith('boss_')) hitStop.trigger();
    }
    renderer?.consume(events, world);
    ui.consume(events, world);
    audio.consume(events);
    events.length = 0;
  }

  function stepOnce(frame: InputFrame): boolean {
    if (!world || screen !== 'playing' || world.phase !== 'playing') return false;
    if (god) {
      world.nodes[0]!.hp = world.nodes[0]!.maxHp;
      world.pulse.hp = world.pulse.maxHp;
    }
    // The recorder rounds the input; the run must be simulated with exactly what is stored.
    stepWorld(world, recorder ? recorder.frame(frame) : frame);
    deliverEvents();
    if (world.phase !== 'playing') { afterPhaseChange(); return false; }
    return true;
  }

  function intensity(w: World): number {
    const core = w.nodes[0]!;
    const v = 0.2 + 0.05 * w.wave.index + 0.4 * Math.min(1, w.viruses.length / 60)
      + (w.wave.isBoss ? 0.25 : 0) + (core.hp < core.maxHp * 0.3 ? 0.15 : 0);
    return Math.min(1, v);
  }

  function frame(now: number): void {
    frameId = requestAnimationFrame(frame);
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    try { tick(dt); } catch (err) {
      cancelAnimationFrame(frameId);
      setScreen('crashed');
      audio.suspend();
      throw err;
    }
  }

  function tick(dt: number): void {
    const r = renderer!;
    if (sizeDirty) { sizeDirty = false; r.resize(innerWidth, innerHeight, devicePixelRatio || 1); }

    const live = screen === 'playing';
    // Panels that cover a frozen scene do not need 60 fps; the menu backdrop does move.
    sincePaint += dt;
    if (!live && screen !== 'menu' && sincePaint < PAUSED_FRAME) return;
    const visualDt = Math.min(0.1, sincePaint);
    sincePaint = 0;

    if (!world) { r.renderIdle(visualDt); return; }

    let alpha = 0;
    if (live && endTimer < 0 && !manual) {
      const w = world;
      alpha = accumulator.advance(hitStop.scale(dt), () => stepOnce(input.sample(r.worldToScreen(w.pulse.x, w.pulse.y))));
      audio.setIntensity(intensity(w));
      if (input.lastDevice !== device) { device = input.lastDevice; ui.setTouch(device === 'touch'); }
      if (quality.frame(dt)) r.setQuality(quality.level);
    } else if (endTimer >= 0) {
      endTimer -= dt;
      if (endTimer < 0) finishRun();
    }
    if (live) ui.updateHud(world);
    r.render(world, alpha, screen === 'paused' ? 0 : visualDt);
  }

  const onAction = (a: UiAction): void => {
    if (a === 'mute') setMuted(!muted, true);
    else if (a === 'pause') { if (screen === 'paused') resume(); else pause(); }
    else if (a === 'confirm') { if (screen !== 'playing') ui.confirm(); }
    else if (performance.now() - offersAt >= OFFER_GUARD_MS) choose(a === 'choose1' ? 0 : a === 'choose2' ? 1 : 2);
  };
  input.onAction(onAction);

  const post = createEmbed(window, (m) => {
    if (m.type === 'host') hostLeaderboard = m.leaderboard;
    else if (m.type === 'mute') setMuted(m.muted, false);
    else if (m.type === 'pause') { if (screen === 'playing') { pause(); hostPaused = true; } }
    else if (hostPaused && !document.hidden) resume();
  }, signal);

  const away = (): void => { pause(); input.reset(); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { away(); audio.suspend(); } else if (screen !== 'paused' && screen !== 'crashed') audio.resume();
  }, { signal });
  window.addEventListener('blur', away, { signal });
  window.addEventListener('pagehide', away, { signal });
  canvas.addEventListener('webglcontextlost', away, { signal });
  window.addEventListener('pointerdown', () => audio.unlock(), { signal });
  window.addEventListener('keydown', () => audio.unlock(), { signal });
  window.addEventListener('resize', () => { sizeDirty = true; }, { signal });
  systemMotion.addEventListener('change', () => {
    if (store.getReducedMotion() === null) { reducedMotion = systemMotion.matches; applyMotion(); }
  }, { signal });

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(frameId);
    lifetime.abort();
    input.destroy();
    audio.destroy();
    ui.destroy();
    renderer?.destroy();
    delete window.__pulsenet;
  }

  try {
    renderer = createRenderer(canvas, { reducedMotion });
  } catch (err) {
    if (!(err instanceof Error) || err.message !== 'webgl2-unavailable') console.error(err);
    screen = 'unsupported';
    ui.setScreen('unsupported');
    return { destroy };
  }
  renderer.setQuality(quality.level);
  setScreen('menu');

  if (params.test) {
    void import('./test-hook').then(({ installTestHook }) => {
      if (destroyed) return;
      installTestHook({
        get screen() { return screen; },
        get quality(): Quality { return quality.level; },
        get world() { return world; },
        start, startDaily, choose, stepOnce,
        setManual: (on) => { manual = on; },
        setGod: (on) => { god = on; if (on) recorder = null; },
      });
    });
  }

  last = performance.now();
  frameId = requestAnimationFrame(frame);
  post({ source: 'pulsenet', type: 'ready' });
  return { destroy };
}

function utcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  // In chunks: spreading a long array into one call overflows the stack.
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
