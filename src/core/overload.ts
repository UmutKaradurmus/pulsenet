import { square } from './math';
import { isBoss, NET, POWER, STEP, tick } from './config';
import { damageVirus, targetable } from './combat';
import { distanceSq } from './geometry';
import { candidates, query } from './grid';
import type { SimWorld } from './state';

export function activateOverload(w: SimWorld): void {
  if (!w.pulse.alive || w.overload < 1) return;
  w.overload = 0;
  for (let i = 0; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (!n.powered || n.hijacked || w.sim.hops[i] < 0) continue;
    w.shockwaves.push({
      x: n.x, y: n.y, radius: 0, maxRadius: POWER.radius,
      delay: POWER.delay * w.sim.hops[i], damage: w.sim.stats.overloadDamage, hits: [],
    });
  }
  w.events.push({ type: 'overload', x: w.nodes[0].x, y: w.nodes[0].y });
}

export function advanceShockwaves(w: SimWorld): void {
  let remaining = 0;
  for (let i = 0; i < w.shockwaves.length; i++) {
    const wave = w.shockwaves[i];
    if (wave.delay > 0) {
      wave.delay = tick(wave.delay);
      w.shockwaves[remaining++] = wave;
      continue;
    }
    wave.radius = Math.min(wave.maxRadius, wave.radius + POWER.speed * STEP);
    const count = query(wave.x, wave.y, wave.radius);
    for (let j = 0; j < count; j++) {
      const v = w.viruses[candidates[j]];
      if (!targetable(v) || wave.hits.includes(v.id) ||
          distanceSq(wave, v) > square(wave.radius + v.radius)) continue;
      wave.hits.push(v.id);
      damageVirus(w, v, wave.damage * (isBoss(v.kind) ? NET.bossResistance : 1));
    }
    for (let j = 0; j < w.shots.length; j++) {
      const shot = w.shots[j];
      if (!shot.dead && shot.owner === 'virus' &&
          distanceSq(wave, shot) <= square(wave.radius + shot.radius)) shot.dead = true;
    }
    if (wave.radius < wave.maxRadius) w.shockwaves[remaining++] = wave;
  }
  w.shockwaves.length = remaining;
}
