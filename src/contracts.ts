/** Contracts between main.ts and the outer layers. Each layer exports a factory returning one of these. */
import type { GameEvent, InputFrame, MutatorId, UpgradeId, World } from './core/types';

/** 0 = low (no bloom, scale 0.6), 1 = medium, 2 = high. */
export type Quality = 0 | 1 | 2;

/** src/render/index.ts → createRenderer(canvas, { reducedMotion }). Throws Error('webgl2-unavailable'). */
export interface Renderer {
  /** CSS pixel size + devicePixelRatio. */
  resize(cssWidth: number, cssHeight: number, dpr: number): void;
  setQuality(q: Quality): void;
  /** Feed simulation events (particles, shake, grid impulses) before render. */
  consume(events: readonly GameEvent[], world: World): void;
  /** `alpha` 0..1 extrapolates between fixed steps; `dt` is real seconds, for visual-only animation. */
  render(world: World, alpha: number, dt: number): void;
  /** CSS pixel → world position, using the current camera. */
  screenToWorld(cssX: number, cssY: number): { x: number; y: number };
  /** World position → CSS pixel; the inverse of screenToWorld. Ignores screen shake. */
  worldToScreen(x: number, y: number): { x: number; y: number };
  /** Animated backdrop for the menu, when there is no run. */
  renderIdle(dt: number): void;
  setReducedMotion(on: boolean): void;
  destroy(): void;
}

export type UiAction = 'pause' | 'mute' | 'confirm' | 'choose1' | 'choose2' | 'choose3';

/** src/input/index.ts → createInput({ surface, joystick, dashButton, overloadButton }). */
export interface Input {
  /** Poll once per simulation step; consumes the edge-triggered actions. `pulseScreen` is the pulse in CSS px, for mouse steering. */
  sample(pulseScreen: { x: number; y: number }): InputFrame;
  onAction(cb: (a: UiAction) => void): void;
  /** Drop every held key/pointer (blur, pause, menu). */
  reset(): void;
  /** When false, gameplay input is ignored but UI actions still fire. */
  setEnabled(on: boolean): void;
  readonly lastDevice: 'keyboard' | 'mouse' | 'touch' | 'gamepad';
  destroy(): void;
}

/** src/audio/index.ts → createAudio(). Must be a safe no-op when WebAudio is missing. */
export interface GameAudio {
  /** Call from a user gesture. */
  unlock(): void;
  consume(events: readonly GameEvent[]): void;
  /** 0..1 drives the adaptive music. */
  setIntensity(v: number): void;
  setMuted(m: boolean): void;
  readonly muted: boolean;
  suspend(): void;
  resume(): void;
  ui(sound: 'hover' | 'click' | 'pick'): void;
  destroy(): void;
}

export type Lang = 'tr' | 'en';
export type Screen = 'menu' | 'playing' | 'paused' | 'levelup' | 'gameover' | 'victory' | 'unsupported' | 'crashed';

export interface UiCallbacks {
  onStart(): void;
  onDaily(): void;
  /** Hand the finished run to the host page's leaderboard. */
  onSubmitScore(): void;
  onPause(): void;
  onResume(): void;
  onRestart(): void;
  onQuit(): void;
  onChoose(index: number): void;
  onEndless(): void;
  onToggleMute(): void;
  onToggleMotion(): void;
  onLang(lang: Lang): void;
  onUiSound(sound: 'hover' | 'click' | 'pick'): void;
}

export interface Best { score: number; wave: number }

/** 'daily': same seed and rule for everyone on one UTC day (YYYY-MM-DD). */
export type GameMode = 'classic' | 'daily';

/** src/ui/index.ts → createUi(root, callbacks, { lang, muted, reducedMotion, best }). Builds all DOM, including the touch controls. */
export interface Ui {
  setScreen(s: Screen, world?: World, best?: Best, isRecord?: boolean): void;
  /** Called every rendered frame while playing; must only touch the DOM for values that changed. */
  updateHud(world: World): void;
  consume(events: readonly GameEvent[], world: World): void;
  showOffers(offers: readonly UpgradeId[], levels: World['upgrades']): void;
  setMuted(m: boolean): void;
  /** Today's rule, shown next to the daily button. */
  setDailyRule(rule: MutatorId): void;
  /** Show the "save score" button on the result panel. */
  setSubmittable(on: boolean): void;
  setReducedMotion(on: boolean): void;
  /** Full-size touch buttons when true, compact mouse buttons when false. */
  setTouch(on: boolean): void;
  /** Gamepad A in a menu: activate the focused control, or the primary button when none is focused. */
  confirm(): void;
  setLang(l: Lang): void;
  /** Elements owned by the UI but driven by the input layer. */
  readonly touch: { joystick: HTMLElement; dashButton: HTMLElement; overloadButton: HTMLElement };
  destroy(): void;
}

/** postMessage contract with the embedding page. */
export type EmbedInMessage =
  | { target: 'pulsenet'; type: 'pause' | 'resume' }
  | { target: 'pulsenet'; type: 'mute'; muted: boolean }
  /** Sent by the host in reply to 'ready' when it can take scores. */
  | { target: 'pulsenet'; type: 'host'; leaderboard: boolean };
export type EmbedOutMessage =
  | { source: 'pulsenet'; type: 'ready' }
  | { source: 'pulsenet'; type: 'gameover'; score: number; wave: number }
  | ({ source: 'pulsenet'; type: 'submit' } & RunRecord);

/** Everything a server needs to replay a run (see src/core/replay.ts). `score` is only for display: never trust it. */
export interface RunRecord {
  rules: number;
  mode: GameMode;
  day: string | null;
  seed: number;
  score: number;
  /** Base64 of the recorded inputs. */
  data: string;
}

/** `window.__pulsenet`, present only with `?test=1`. While `manual` is on, real time does not advance the simulation. */
export interface TestHook {
  readonly screen: Screen;
  readonly quality: Quality;
  /** Structured clone of the current world, or null in the menu. */
  snapshot(): World | null;
  start(seed?: number): void;
  startDaily(): void;
  setManual(on: boolean): void;
  /** Run up to `n` fixed steps with a constant input; stops early when the phase leaves 'playing'. Returns the steps run. */
  step(n: number, input?: Partial<InputFrame>): number;
  choose(index: number): void;
  /** Core and pulse are refilled before every step. */
  setGod(on: boolean): void;
}
