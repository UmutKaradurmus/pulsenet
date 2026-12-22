export interface Point { x: number; y: number }
export interface MovingPoint extends Point { vx: number; vy: number }

export function distanceSq(a: Point, b: Point): number {
  const x = a.x - b.x;
  const y = a.y - b.y;
  return x * x + y * y;
}

export function distance(a: Point, b: Point): number {
  return Math.sqrt(distanceSq(a, b));
}

export function projection(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  return length === 0 ? 0 :
    Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length));
}

export function segmentDistanceSq(p: Point, a: Point, b: Point): number {
  const t = projection(p, a, b);
  const x = p.x - a.x - t * (b.x - a.x);
  const y = p.y - a.y - t * (b.y - a.y);
  return x * x + y * y;
}

function cross(p: Point, a: Point, b: Point): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

export function inTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const x = cross(p, a, b);
  const y = cross(p, b, c);
  const z = cross(p, c, a);
  return (x >= 0 && y >= 0 && z >= 0) || (x <= 0 && y <= 0 && z <= 0);
}

export function leadAngle(from: Point, target: MovingPoint, speed: number): number {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const { vx, vy } = target;
  const a = vx * vx + vy * vy - speed * speed;
  const b = 2 * (dx * vx + dy * vy);
  const c = dx * dx + dy * dy;
  const discriminant = b * b - 4 * a * c;
  let t = 0;
  if (Math.abs(a) < 1e-9) {
    if (b < 0) t = -c / b;
  } else if (discriminant >= 0) {
    const root = Math.sqrt(discriminant);
    const first = (-b - root) / (2 * a);
    const second = (-b + root) / (2 * a);
    if (first > 0) t = first;
    if (second > 0 && (!t || second < t)) t = second;
  }
  return atan2(dy + vy * t, dx + vx * t);
}

export function moveToward(
  body: MovingPoint, x: number, y: number, speed: number,
): void {
  const dx = x - body.x;
  const dy = y - body.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  body.vx = length ? speed * dx / length : speed;
  body.vy = length ? speed * dy / length : 0;
}import { atan2 } from './math';

