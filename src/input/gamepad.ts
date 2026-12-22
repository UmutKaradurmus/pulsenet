import type { Command } from './keyboard';
import { radial, type Vector } from './joystick';

const buttonIndices = [0, 2, 9, 14, 12, 15] as const;

export function buttonMask(buttons: ReadonlyArray<Pick<GamepadButton, 'pressed'>>): number {
  let mask = 0;
  for (let i = 0; i < buttonIndices.length; i++) {
    if (buttons[buttonIndices[i]]?.pressed) mask |= 1 << i;
  }
  return mask;
}

export function padCommand(bit: number, enabled: boolean): Command | undefined {
  switch (bit) {
    case 1: return enabled ? 'dash' : 'confirm';
    case 2: return enabled ? 'overload' : undefined;
    case 4: return 'pause';
    case 8: return enabled ? undefined : 'choose1';
    case 16: return enabled ? undefined : 'choose2';
    case 32: return enabled ? undefined : 'choose3';
    default: return undefined;
  }
}

export function padDirection(out: Vector, x: number, y: number): void {
  radial(out, x, y, 0.2);
}

export function bindGamepad(
  host: Window,
  signal: AbortSignal,
  enabled: () => boolean,
  activate: () => void,
  dispatch: (command: Command) => void,
) {
  const vector: Vector = { x: 0, y: 0 };
  let index = -1;
  let previous = 0;
  let prime = true;
  let frame: number | null = null;
  let generation = 0;

  function read(): Gamepad | null {
    try {
      const pads = host.navigator.getGamepads?.();
      if (!pads) return null;
      const current = pads[index];
      if (current?.connected) return current;
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        if (pad?.connected) return pad;
      }
    } catch {
      // Embedded documents may be denied the gamepad permission.
    }
    return null;
  }

  function poll(): boolean {
    const pad = read();
    if (!pad) {
      vector.x = vector.y = 0;
      index = -1;
      prime = true;
      return false;
    }

    const playing = enabled();
    const mask = buttonMask(pad.buttons);
    const edges = prime || index !== pad.index ? 0 : mask & ~previous;
    previous = mask;
    index = pad.index;
    prime = false;

    if (playing) {
      const x = vector.x;
      const y = vector.y;
      padDirection(vector, pad.axes[0] ?? 0, pad.axes[1] ?? 0);
      if ((vector.x || vector.y) && (x !== vector.x || y !== vector.y)) activate();
    } else {
      vector.x = vector.y = 0;
    }

    const start = generation;
    for (let bit = 1; bit <= 32; bit <<= 1) {
      if (!(edges & bit)) continue;
      const command = padCommand(bit, playing);
      if (!command) continue;
      activate();
      dispatch(command);
      if (generation !== start || signal.aborted || enabled() !== playing) break;
    }
    return true;
  }

  function stop(): void {
    if (frame !== null) host.cancelAnimationFrame(frame);
    frame = null;
  }

  function menuPoll(): void {
    frame = null;
    if (signal.aborted || enabled()) return;
    if (poll() && !enabled() && !signal.aborted && frame === null) {
      frame = host.requestAnimationFrame(menuPoll);
    }
  }

  function sync(): void {
    stop();
    if (!enabled() && !signal.aborted && read()) {
      frame = host.requestAnimationFrame(menuPoll);
    }
  }

  function reset(): void {
    generation++;
    vector.x = vector.y = 0;
    previous = 0;
    prime = true;
    sync();
  }

  host.addEventListener('gamepadconnected', sync, { signal });
  host.addEventListener('gamepaddisconnected', reset, { signal });
  signal.addEventListener('abort', stop, { once: true });
  sync();

  return { vector, poll, reset };
}
