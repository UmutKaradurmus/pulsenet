import { chooseUpgrade, stepWorld } from '../../../src/core';
import { createWorld } from '../../../src/core/state';
import type { SimVirus, SimWorld } from '../../../src/core/state';
import type { InputFrame, VirusKind } from '../../../src/core/types';
import { spawnVirus } from '../../../src/core/waves';

export const idle: InputFrame = { moveX: 0, moveY: 0, dash: false, overload: false };

export function sandbox(seed = 1): SimWorld {
  const w = createWorld(seed);
  w.wave.countdown = 1e6;
  w.events.length = 0;
  return w;
}

export function enemy(
  w: SimWorld, kind: VirusKind, x: number, y: number, elite = false, warning = 0,
): SimVirus {
  const v = spawnVirus(w, { kind, x, y, elite, warning, time: 0 });
  if (!v) throw new Error('Enemy cap reached in fixture');
  return v;
}

export function run(w: SimWorld, steps: number, input = idle): void {
  for (let i = 0; i < steps; i++) stepWorld(w, input);
}

export function godStep(w: SimWorld, input = idle): void {
  while (w.phase === 'levelup') chooseUpgrade(w, 0);
  w.nodes[0].hp = w.nodes[0].maxHp;
  if (w.pulse.alive) w.pulse.hp = w.pulse.maxHp;
  w.events.length = 0;
  stepWorld(w, input);
}
