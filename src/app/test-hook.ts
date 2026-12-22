import type { InputFrame } from '../core/types';
import type { TestHook } from '../contracts';

export interface HookTarget {
  readonly screen: TestHook['screen'];
  readonly quality: TestHook['quality'];
  readonly world: ReturnType<TestHook['snapshot']>;
  start(seed?: number): void;
  startDaily(): void;
  setManual(on: boolean): void;
  setGod(on: boolean): void;
  choose(index: number): void;
  /** One simulation step with event delivery; false when the run is not playing. */
  stepOnce(input: InputFrame): boolean;
}

declare global {
  interface Window { __pulsenet?: TestHook }
}

export function installTestHook(t: HookTarget): void {
  window.__pulsenet = {
    get screen() { return t.screen; },
    get quality() { return t.quality; },
    snapshot: () => (t.world ? structuredClone(t.world) : null),
    start: (seed) => t.start(seed),
    startDaily: () => t.startDaily(),
    setManual: (on) => t.setManual(on),
    setGod: (on) => t.setGod(on),
    choose: (i) => t.choose(i),
    step(n, input = {}) {
      let done = 0;
      while (done < n && t.stepOnce({ moveX: input.moveX ?? 0, moveY: input.moveY ?? 0, dash: !!input.dash && done === 0, overload: !!input.overload && done === 0 })) done++;
      return done;
    },
  };
}
