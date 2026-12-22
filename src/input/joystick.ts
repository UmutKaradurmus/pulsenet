export interface Vector {
  x: number;
  y: number;
}

export interface Stick extends Vector {
  originX: number;
  originY: number;
}

export const STICK_RADIUS = 56;

export function radial(
  out: Vector,
  x: number,
  y: number,
  deadZone: number,
  radius = 1,
): void {
  const length = Math.hypot(x, y);
  if (length <= deadZone || !Number.isFinite(length)) {
    out.x = 0;
    out.y = 0;
    return;
  }

  const scale = Math.min(1, (length - deadZone) / (radius - deadZone)) / length;
  out.x = x * scale;
  out.y = y * scale;
}

export function dragStick(stick: Stick, x: number, y: number): void {
  const dx = x - stick.originX;
  const dy = y - stick.originY;
  const distance = Math.hypot(dx, dy);

  // Keep the thumb at the rim so reversing direction responds immediately.
  if (distance > STICK_RADIUS) {
    const scale = STICK_RADIUS / distance;
    stick.originX = x - dx * scale;
    stick.originY = y - dy * scale;
  }

  radial(stick, dx, dy, STICK_RADIUS * 0.12, STICK_RADIUS);
}

export function mouseDirection(
  out: Vector,
  x: number,
  y: number,
  pulse: Vector,
): void {
  radial(out, x - pulse.x, y - pulse.y, 12, 60);
}
