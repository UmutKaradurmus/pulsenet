import { Batch, Shape } from './batch';
import { AMBER, BLUE, CYAN, PINK, RED, VIOLET } from './palette';

const COUNT = 12;
const PROWLERS = [Shape.Crawler, Shape.Shooter, Shape.Tank, Shape.Crawler, Shape.Splitter, Shape.Shooter, Shape.Crawler] as const;

/** Menu backdrop: a complete, breathing network with viruses circling just out of reach. */
export function drawIdle(batch: Batch, time: number, scale: number): void {
  const phase = time * 0.047;
  const spoke = (i: number) => (i % 2 === 0 ? 470 : 300);
  const x = (i: number) => Math.cos(phase + i * Math.PI / 6) * spoke(i);
  const y = (i: number) => Math.sin(phase + i * Math.PI / 6) * spoke(i);

  for (let i = 0; i < COUNT; i++) {
    const n = i + 1;
    batch.line(Shape.Link, x(i), y(i), x(n), y(n), 1.8, i % 3 === 0 ? VIOLET : CYAN, 0.85, 0.33, 1, 1, 0, i);
    if (i % 2 === 1) batch.line(Shape.Link, 0, 0, x(i), y(i), 1.8, CYAN, 0.8, 0.3, 1, 1, 0, i);
  }
  for (let i = 0; i < COUNT; i++) {
    const r = (30 + 3 * Math.sin(time * 1.1 + i)) * scale;
    batch.push(Shape.Node, x(i), y(i), r, r, i % 2 ? CYAN : BLUE, 0, 1, 0.27, 0, 1, 1, 0, i);
  }
  batch.push(Shape.Core, 0, 0, 66, 66, AMBER, 0, 1, 0.44, 0, 1);

  for (let i = 0; i < PROWLERS.length; i++) {
    const a = -time * 0.05 + i * Math.PI * 2 / PROWLERS.length;
    const orbit = 780 + 50 * Math.sin(time * 0.6 + i * 1.7);
    const shape = PROWLERS[i]!;
    const r = (shape === Shape.Tank ? 40 : 27) * scale;
    batch.push(shape, Math.cos(a) * orbit, Math.sin(a) * orbit, r, r,
      shape === Shape.Shooter || shape === Shape.Splitter ? PINK : RED, a + Math.PI, 0.9, 0.3, 0, 0.8, 0, 0, i);
  }
  for (let i = 0; i < 3; i++) {
    const a = time * (0.3 + i * 0.07) + i * 2.1;
    const orbit = 420 + i * 95;
    batch.push(Shape.Pulse, Math.cos(a) * orbit, Math.sin(a) * orbit, 22 * scale, 22 * scale, CYAN,
      a + Math.PI * 0.5, 0.95, 0.45, 0, 0.8);
  }
}
