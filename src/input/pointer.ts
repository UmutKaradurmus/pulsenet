import type { Command } from './keyboard';
import { dragStick, mouseDirection, type Stick, type Vector } from './joystick';

export interface InputElements {
  surface: HTMLElement;
  joystick: HTMLElement;
  dashButton: HTMLElement;
  overloadButton: HTMLElement;
}

export function isStickStart(x: number, width: number): boolean {
  return width > 0 && x >= 0 && x < width * 0.6;
}

export function rightPressed(previous: number, current: number): boolean {
  return (current & 2) !== 0 && (previous & 2) === 0;
}

export function bindPointer(
  elements: InputElements,
  signal: AbortSignal,
  enabled: () => boolean,
  activate: (device: 'mouse' | 'touch') => void,
  dispatch: (command: Command) => void,
) {
  const { surface, joystick, dashButton, overloadButton } = elements;
  const stick: Stick = { x: 0, y: 0, originX: 0, originY: 0 };
  const mouse: Vector = { x: 0, y: 0 };
  let stickId: number | null = null;
  let mouseId: number | null = null;
  let mouseX = 0;
  let mouseY = 0;
  let buttons = 0;

  const oldTouchAction = surface.style.touchAction;
  const oldOverscroll = surface.style.overscrollBehavior;
  const oldTransform = joystick.style.transform;
  const oldVisibility = joystick.style.visibility;
  const oldX = joystick.style.getPropertyValue('--stick-x');
  const oldY = joystick.style.getPropertyValue('--stick-y');
  const oldDashTouch = dashButton.style.touchAction;
  const oldOverloadTouch = overloadButton.style.touchAction;

  surface.style.touchAction = 'none';
  surface.style.overscrollBehavior = 'none';
  dashButton.style.touchAction = 'none';
  overloadButton.style.touchAction = 'none';
  joystick.style.visibility = 'hidden';

  function capture(id: number): void {
    try {
      surface.setPointerCapture(id);
    } catch {
      // A cancelled pointer may have disappeared before dispatch finishes.
    }
  }

  function release(id: number | null): void {
    if (id === null) return;
    try {
      if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
    } catch {
      // Capture is released automatically when a surface is detached.
    }
  }

  function drawStick(x: number, y: number): void {
    joystick.style.transform =
      `translate3d(${stick.originX}px, ${stick.originY}px, 0) translate(-50%, -50%)`;
    joystick.style.setProperty('--stick-x', `${x - stick.originX}px`);
    joystick.style.setProperty('--stick-y', `${y - stick.originY}px`);
    joystick.style.visibility = 'visible';
  }

  function updateMouse(event: PointerEvent): void {
    const previous = buttons;
    buttons = event.buttons;
    if (buttons & 1) {
      const rect = surface.getBoundingClientRect();
      mouseX = event.clientX - rect.left;
      mouseY = event.clientY - rect.top;
      activate('mouse');
    } else {
      mouse.x = mouse.y = 0;
    }

    if (rightPressed(previous, buttons)) {
      activate('mouse');
      dispatch('dash');
    }
  }

  function down(event: PointerEvent): void {
    if (!enabled()) return;
    if (event.pointerType === 'mouse') {
      if (!(event.buttons & 3)) return;
      mouseId = event.pointerId;
      capture(mouseId);
      updateMouse(event);
      event.preventDefault();
      return;
    }

    if (event.pointerType !== 'touch' || stickId !== null) return;
    const rect = surface.getBoundingClientRect();
    const x = event.clientX - rect.left;
    if (!isStickStart(x, rect.width)) return;

    stickId = event.pointerId;
    stick.originX = x;
    stick.originY = event.clientY - rect.top;
    stick.x = stick.y = 0;
    capture(stickId);
    activate('touch');
    drawStick(x, stick.originY);
    event.preventDefault();
  }

  function move(event: PointerEvent): void {
    if (!enabled()) return;
    if (event.pointerType === 'mouse') {
      if (event.pointerId === mouseId) updateMouse(event);
      return;
    }
    if (event.pointerId !== stickId) return;

    const rect = surface.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    dragStick(stick, x, y);
    if (stick.x || stick.y) activate('touch');
    drawStick(x, y);
  }

  function end(event: PointerEvent): void {
    if (event.pointerId === stickId) {
      stickId = null;
      stick.x = stick.y = 0;
      joystick.style.visibility = 'hidden';
    }
    if (event.pointerId === mouseId) {
      mouseId = null;
      buttons = 0;
      mouse.x = mouse.y = 0;
    }
  }

  function button(element: HTMLElement, command: 'dash' | 'overload'): void {
    element.addEventListener('pointerdown', event => {
      event.stopPropagation();
      if (!enabled() || event.button !== 0) return;
      event.preventDefault();
      activate(event.pointerType === 'mouse' ? 'mouse' : 'touch');
      dispatch(command);
    }, { signal });

    element.addEventListener('click', event => {
      if (event.detail !== 0 || !enabled()) return;
      event.stopPropagation();
      dispatch(command);
    }, { signal });
  }

  function prevent(event: Event): void {
    if (enabled() && event.cancelable) event.preventDefault();
  }

  surface.addEventListener('pointerdown', down, { signal });
  surface.addEventListener('pointermove', move, { signal });
  surface.addEventListener('pointerup', end, { signal });
  surface.addEventListener('pointercancel', end, { signal });
  surface.addEventListener('lostpointercapture', end, { signal });
  surface.addEventListener('contextmenu', event => event.preventDefault(), { signal });
  surface.addEventListener('touchmove', prevent, { signal, passive: false });
  surface.addEventListener('gesturestart', prevent, { signal, passive: false });
  button(dashButton, 'dash');
  button(overloadButton, 'overload');

  function reset(): void {
    const touch = stickId;
    const pointer = mouseId;
    stickId = mouseId = null;
    buttons = 0;
    mouse.x = mouse.y = stick.x = stick.y = 0;
    joystick.style.visibility = 'hidden';
    release(touch);
    release(pointer);
  }

  signal.addEventListener('abort', () => {
    reset();
    surface.style.touchAction = oldTouchAction;
    surface.style.overscrollBehavior = oldOverscroll;
    dashButton.style.touchAction = oldDashTouch;
    overloadButton.style.touchAction = oldOverloadTouch;
    joystick.style.transform = oldTransform;
    joystick.style.visibility = oldVisibility;
    joystick.style.setProperty('--stick-x', oldX);
    joystick.style.setProperty('--stick-y', oldY);
  }, { once: true });

  return {
    mouse,
    stick,
    reset,
    sample(pulse: Vector): void {
      if (buttons & 1) mouseDirection(mouse, mouseX, mouseY, pulse);
    },
  };
}
