import { pick, steer } from '../balance/bots.ts';
import { createRng } from '../../src/core/rng.ts';

let iteration = 0;
let rng = createRng(0);
const input = { moveX: 0, moveY: 0, dash: false, overload: false };

export function begin(seed) {
  const hook = window.__pulsenet;
  hook.setManual(true);
  hook.setGod(false);
  hook.start(seed);
  iteration = 0;
  rng = createRng(seed ^ 0x5eed);
  input.moveX = 0;
  input.moveY = 0;
  input.dash = false;
  input.overload = false;
}

function matches(world, milestone) {
  switch (milestone) {
    case 'wave-1':
      return world.wave.index === 1 && world.time >= 3;
    case 'firewall':
      return world.firewalls.length > 0;
    case 'levelup':
      return world.phase === 'levelup';
    case 'trojan':
      return world.viruses.some(v => v.kind === 'boss_trojan' && v.spawning <= 0);
    case 'hydra':
      return world.viruses.some(v => v.kind === 'boss_hydra' && v.spawning <= 0);
    case 'victory':
      return world.phase === 'victory';
    default:
      throw new Error(`Unknown milestone ${milestone}`);
  }
}

export function advance(milestone) {
  const hook = window.__pulsenet;

  // Keep the bot's decision cadence, including separate upgrade iterations.
  while (iteration < 60 * 600) {
    const world = hook.snapshot();
    if (matches(world, milestone)) {
      return { wave: world.wave.index, time: world.time, phase: world.phase };
    }
    if (world.phase === 'levelup') {
      hook.choose(pick(world, 'good', rng));
      iteration++;
      continue;
    }
    if (world.phase !== 'playing') {
      throw new Error(`Reached ${world.phase} before ${milestone} at ${world.time}s`);
    }

    input.dash = false;
    input.overload = false;
    if (iteration % 8 === 0) steer(world, 'good', rng, input);

    const count = 8 - iteration % 8;
    const completed = hook.step(count, input);
    // The hook excludes the step that changes phase from its return count.
    iteration += completed + Number(completed < count);
  }

  throw new Error(`Bot did not reach ${milestone} within 600 simulated seconds`);
}
