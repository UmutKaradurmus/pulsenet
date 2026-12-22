import { MAX_EVENTS, STEP } from './config';
import { advanceWave, checkWave } from './waves';
import { autoFire, movePulse, regeneratePulse } from './pulse';
import { fireTurrets, networkDamage, recomputePower, regenerateNetwork } from './network';
import { rebuildGrid } from './grid';
import { advanceViruses } from './viruses';
import { advanceShots } from './shots';
import { activateOverload, advanceShockwaves } from './overload';
import { compact, decayCombo } from './combat';
import { advanceBits } from './bits';
import { openOffers } from './upgrades';
import type { SimWorld } from './state';
import type { InputFrame, World } from './types';

export function stepWorld(world: World, input: InputFrame): void {
  if (world.phase !== 'playing') return;
  const w = world as SimWorld;
  w.sim.steps++;
  w.time = w.sim.steps * STEP;
  advanceWave(w);
  movePulse(w, input);
  recomputePower(w);
  if (input.overload) activateOverload(w);
  rebuildGrid(w);
  advanceViruses(w);
  // Separation and charges can cross cell boundaries before projectile tests.
  rebuildGrid(w);
  fireTurrets(w);
  autoFire(w);
  advanceShots(w);
  networkDamage(w);
  advanceShockwaves(w);
  compact(w);
  advanceBits(w);
  regeneratePulse(w);
  regenerateNetwork(w);
  decayCombo(w);
  checkWave(w);
  openOffers(w);
  if (w.events.length > MAX_EVENTS) {
    w.events.copyWithin(0, w.events.length - MAX_EVENTS);
    w.events.length = MAX_EVENTS;
  }
}
