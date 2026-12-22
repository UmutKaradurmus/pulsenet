import { describe, expect, it } from 'vitest';
import { bindKeyboard, keyCommand, keyboardDirection } from '../../../src/input/keyboard';
import { buttonMask, padCommand, padDirection } from '../../../src/input/gamepad';
import { dragStick, mouseDirection, radial, STICK_RADIUS } from '../../../src/input/joystick';
import { isStickStart, rightPressed } from '../../../src/input/pointer';

describe('keyboard bindings', () => {
  it.each([
    ['KeyW', 0, -1],
    ['ArrowUp', 0, -1],
    ['KeyS', 0, 1],
    ['ArrowDown', 0, 1],
    ['KeyA', -1, 0],
    ['ArrowLeft', -1, 0],
    ['KeyD', 1, 0],
    ['ArrowRight', 1, 0],
  ] as const)('%s moves in the expected direction', (code, x, y) => {
    const out = { x: 0, y: 0 };
    keyboardDirection(new Set([code]), out);
    expect(out).toEqual({ x, y });
  });

  it.each([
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
  ] as const)('%s maps to %s', (code, action) => {
    expect(keyCommand(code, true)).toBe(action);
  });

  it('leaves Enter to a focused control', () => {
    expect(keyCommand('Enter', false)).toBeUndefined();
    expect(keyCommand('NumpadEnter', false)).toBeUndefined();
    expect(keyCommand('KeyM', false)).toBe('mute');
  });

  it('normalizes diagonals, cancels opposites and clears released keys', () => {
    const keys = new Set(['KeyW', 'ArrowRight']);
    const out = { x: 0, y: 0 };
    keyboardDirection(keys, out);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1);
    expect(out.y).toBeCloseTo(-Math.SQRT1_2);
    keys.add('KeyS');
    keyboardDirection(keys, out);
    expect(out).toEqual({ x: 1, y: 0 });
    keys.clear();
    keyboardDirection(keys, out);
    expect(out).toEqual({ x: 0, y: 0 });
  });

  it('does not double movement from equivalent keys', () => {
    const out = { x: 0, y: 0 };
    keyboardDirection(new Set(['KeyD', 'ArrowRight']), out);
    expect(out).toEqual({ x: 1, y: 0 });
  });
});

describe('pointer controls', () => {
  it('rescales mouse steering between 12 and 60 CSS pixels', () => {
    const out = { x: 0, y: 0 };
    const pulse = { x: 100, y: 80 };
    mouseDirection(out, 112, 80, pulse);
    expect(out).toEqual({ x: 0, y: 0 });
    mouseDirection(out, 136, 80, pulse);
    expect(out.x).toBeCloseTo(0.5);
    mouseDirection(out, 100, 20, pulse);
    expect(out.y).toBeCloseTo(-1);
    mouseDirection(out, 500, 480, pulse);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1);
  });

  it('detects a right-button edge during left-button steering', () => {
    expect(rightPressed(0, 2)).toBe(true);
    expect(rightPressed(1, 3)).toBe(true);
    expect(rightPressed(3, 3)).toBe(false);
    expect(rightPressed(3, 2)).toBe(false);
    expect(rightPressed(2, 0)).toBe(false);
    expect(rightPressed(0, 1)).toBe(false);
  });

  it('reserves the right 40 percent for explicit controls', () => {
    expect(isStickStart(0, 1000)).toBe(true);
    expect(isStickStart(599.9, 1000)).toBe(true);
    expect(isStickStart(600, 1000)).toBe(false);
    expect(isStickStart(999, 1000)).toBe(false);
    expect(isStickStart(-1, 1000)).toBe(false);
  });

  it('floats the origin beyond the rim and permits immediate reversal', () => {
    const stick = { originX: 20, originY: 50, x: 0, y: 0 };
    dragStick(stick, 25, 50);
    expect(stick.x).toBe(0);
    dragStick(stick, 200, 50);
    expect(stick.originX).toBe(200 - STICK_RADIUS);
    expect(stick.x).toBeCloseTo(1);
    dragStick(stick, stick.originX - 20, 50);
    expect(stick.x).toBeLessThan(0);
    expect(stick.y).toBe(0);
  });

  it('keeps diagonal drags within the circular rim', () => {
    const stick = { originX: 0, originY: 0, x: 0, y: 0 };
    dragStick(stick, 120, 160);
    expect(Math.hypot(120 - stick.originX, 160 - stick.originY)).toBeCloseTo(56);
    expect(stick.x).toBeCloseTo(0.6);
    expect(stick.y).toBeCloseTo(0.8);
  });

  it('rejects invalid axis data', () => {
    const out = { x: 1, y: 1 };
    radial(out, Number.NaN, 0, 0.2);
    expect(out).toEqual({ x: 0, y: 0 });
  });
});

describe('gamepad controls', () => {
  it.each([
    [0, 'dash', 'confirm'],
    [2, 'overload', undefined],
    [9, 'pause', 'pause'],
    [14, undefined, 'choose1'],
    [12, undefined, 'choose2'],
    [15, undefined, 'choose3'],
  ] as const)('maps standard button %i in gameplay and menus', (index, play, menu) => {
    const buttons = Array.from({ length: 16 }, (_, i) => ({ pressed: i === index }));
    const mask = buttonMask(buttons);
    expect(padCommand(mask, true)).toBe(play);
    expect(padCommand(mask, false)).toBe(menu);
  });

  it('detects newly pressed buttons independently', () => {
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false }));
    buttons[0].pressed = true;
    const first = buttonMask(buttons);
    expect(buttonMask(buttons) & ~first).toBe(0);
    buttons[2].pressed = true;
    const edge = buttonMask(buttons) & ~first;
    expect(padCommand(edge, true)).toBe('overload');
    expect(buttonMask([])).toBe(0);
  });

  it('applies a radial dead zone with continuous rescaling', () => {
    const out = { x: 0, y: 0 };
    padDirection(out, 0.2, 0);
    expect(out.x).toBe(0);
    padDirection(out, 0.6, 0);
    expect(out.x).toBeCloseTo(0.5);
    padDirection(out, 1, 1);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1);
    expect(out.x).toBeCloseTo(Math.SQRT1_2);
  });
});

describe('held keys', () => {
  it('survive being disabled (upgrade screen) but not a reset (focus loss)', () => {
    const host = Object.assign(new EventTarget(), { document: { activeElement: null, body: {} } });
    const abort = new AbortController();
    let enabled = true;
    const keyboard = bindKeyboard(host as unknown as Window, abort.signal, () => enabled, () => {}, () => {});
    const press = (type: string, code: string) => host.dispatchEvent(Object.assign(new Event(type), { code }));
    press('keydown', 'KeyD');
    enabled = false;
    press('keydown', 'KeyS');
    press('keyup', 'KeyD');
    enabled = true;
    expect(keyboard.vector).toEqual({ x: 0, y: 1 });
    keyboard.reset();
    expect(keyboard.vector).toEqual({ x: 0, y: 0 });
    abort.abort();
  });
});
