import type { UiAction } from '../contracts';
import type { Vector } from './joystick';

export type Command = UiAction | 'dash' | 'overload';

const bindings = new Map<string, Command>([
  ['Space', 'dash'],
  ['ShiftLeft', 'dash'],
  ['ShiftRight', 'dash'],
  ['KeyE', 'overload'],
  ['KeyQ', 'overload'],
  ['Escape', 'pause'],
  ['KeyP', 'pause'],
  ['KeyM', 'mute'],
  ['Digit1', 'choose1'],
  ['Digit2', 'choose2'],
  ['Digit3', 'choose3'],
  ['Numpad1', 'choose1'],
  ['Numpad2', 'choose2'],
  ['Numpad3', 'choose3'],
  ['Enter', 'confirm'],
  ['NumpadEnter', 'confirm'],
]);

const movement = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
]);

export function keyCommand(code: string, bodyFocused: boolean): Command | undefined {
  const command = bindings.get(code);
  return command === 'confirm' && !bodyFocused ? undefined : command;
}

export function keyboardDirection(keys: ReadonlySet<string>, out: Vector): void {
  const x = Number(keys.has('KeyD') || keys.has('ArrowRight'))
    - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const y = Number(keys.has('KeyS') || keys.has('ArrowDown'))
    - Number(keys.has('KeyW') || keys.has('ArrowUp'));
  const scale = x && y ? Math.SQRT1_2 : 1;
  out.x = x * scale;
  out.y = y * scale;
}

export function bindKeyboard(
  host: Window,
  signal: AbortSignal,
  enabled: () => boolean,
  activate: () => void,
  dispatch: (command: Command) => void,
) {
  const keys = new Set<string>();
  const vector: Vector = { x: 0, y: 0 };

  function down(event: KeyboardEvent): void {
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const code = event.code;
    if (enabled() && (code === 'Space' || code.startsWith('Arrow'))) {
      event.preventDefault();
    }
    if (event.repeat) return;

    if (movement.has(code)) {
      // Tracked even while disabled: a key held through the upgrade screen must still steer afterwards.
      if (keys.has(code)) return;
      keys.add(code);
      keyboardDirection(keys, vector);
      if (enabled()) activate();
      return;
    }

    const command = keyCommand(code, host.document.activeElement === host.document.body);
    if (!command) return;
    if (!enabled() && (command === 'dash' || command === 'overload')) return;
    activate();
    dispatch(command);
  }

  function up(event: KeyboardEvent): void {
    // macOS sends no keyup for keys released while Cmd is held.
    if (event.key === 'Meta') {
      keys.clear();
      keyboardDirection(keys, vector);
      return;
    }
    // Modifiers can change between keydown and keyup.
    if (!keys.delete(event.code)) return;
    keyboardDirection(keys, vector);
    if (vector.x || vector.y) activate();
  }

  host.addEventListener('keydown', down, { signal });
  host.addEventListener('keyup', up, { signal });

  return {
    vector,
    reset(): void {
      keys.clear();
      vector.x = vector.y = 0;
    },
  };
}
