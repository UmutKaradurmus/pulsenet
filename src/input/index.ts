import type { Input, UiAction } from '../contracts';
import type { InputFrame } from '../core/types';
import { bindGamepad } from './gamepad';
import { bindKeyboard, type Command } from './keyboard';
import { bindPointer, type InputElements } from './pointer';
import type { Vector } from './joystick';

type Device = Input['lastDevice'];

const devices: readonly Device[] = ['keyboard', 'mouse', 'touch', 'gamepad'];

export function createInput(elements: InputElements, host: Window = window): Input {
  const controller = new AbortController();
  const { signal } = controller;
  const order: Record<Device, number> = {
    keyboard: 0, mouse: 0, touch: 0, gamepad: 0,
  };
  const result: InputFrame = { moveX: 0, moveY: 0, dash: false, overload: false };
  let serial = 0;
  let last: Device = 'keyboard';
  let active = false;
  let dash = false;
  let overload = false;
  let callback: ((action: UiAction) => void) | undefined;

  function enabled(): boolean {
    return active && !signal.aborted;
  }

  function activate(device: Device): void {
    last = device;
    order[device] = ++serial;
  }

  function dispatch(command: Command): void {
    if (signal.aborted) return;
    if (command === 'dash') {
      if (active) dash = true;
    } else if (command === 'overload') {
      if (active) overload = true;
    } else {
      callback?.(command);
    }
  }

  const keyboard = bindKeyboard(host, signal, enabled, () => activate('keyboard'), dispatch);
  const pointer = bindPointer(elements, signal, enabled, activate, dispatch);
  const pad = bindGamepad(host, signal, enabled, () => activate('gamepad'), dispatch);

  const vectors: Record<Device, Vector> = {
    keyboard: keyboard.vector,
    mouse: pointer.mouse,
    touch: pointer.stick,
    gamepad: pad.vector,
  };

  /** Everything except held movement keys. */
  function release(): void {
    dash = overload = false;
    pointer.reset();
    pad.reset();
    result.moveX = result.moveY = 0;
    result.dash = result.overload = false;
  }

  function reset(): void {
    keyboard.reset();
    release();
  }

  host.addEventListener('blur', reset, { signal });
  host.document.addEventListener('visibilitychange', reset, { signal });

  return {
    sample(pulseScreen): InputFrame {
      result.moveX = result.moveY = 0;
      result.dash = result.overload = false;
      if (!enabled()) return result;
      pad.poll();

      // A synchronous pause callback can change screens during polling.
      if (!enabled()) return result;
      pointer.sample(pulseScreen);
      let newest = -1;

      for (let i = 0; i < devices.length; i++) {
        const device = devices[i];
        const vector = vectors[device];
        if ((!vector.x && !vector.y) || order[device] <= newest) continue;
        newest = order[device];
        result.moveX = vector.x;
        result.moveY = vector.y;
      }

      const length = Math.hypot(result.moveX, result.moveY);
      if (length > 1) {
        result.moveX /= length;
        result.moveY /= length;
      }
      result.dash = dash;
      result.overload = overload;
      dash = overload = false;
      return result;
    },

    onAction(cb): void {
      if (!signal.aborted) callback = cb;
    },

    reset,

    setEnabled(on): void {
      if (signal.aborted || active === on) return;
      active = on;
      release();
    },

    get lastDevice(): Device {
      return last;
    },

    destroy(): void {
      if (signal.aborted) return;
      active = false;
      controller.abort();
      callback = undefined;
      reset();
    },
  };
}
