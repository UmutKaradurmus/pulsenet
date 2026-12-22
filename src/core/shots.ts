import { cos, sin, square } from './math';
import { BONUS, ENEMY, PLAYER, STEP, tick } from './config';
import { damageVirus, targetable } from './combat';
import { distanceSq } from './geometry';
import type { Point } from './geometry';
import { candidates, chainCandidates, query } from './grid';
import { damageNode } from './network';
import { damagePulse } from './pulse';
import type { SimShot, SimVirus, SimWorld } from './state';
import type { Shot } from './types';

export function nearestVirus(w: SimWorld, from: Point, range: number): SimVirus | undefined {
  let nearest: SimVirus | undefined;
  let best = range;
  for (let i = 0; i < w.viruses.length; i++) {
    const v = w.viruses[i];
    if (!targetable(v)) continue;
    const d = distanceSq(from, v);
    if (d > square(range + v.radius)) continue;
    const edge = Math.sqrt(d) - v.radius;
    if (edge < best || (!nearest && edge <= best)) {
      best = edge;
      nearest = v;
    }
  }
  return nearest;
}

export function fireShot(
  w: SimWorld, from: Point, angle: number, owner: Shot['owner'],
  speed: number, radius: number, life: number, damage: number,
  pierce = 0, crit = false, nodeDamage = 0,
): void {
  w.shots.push({
    id: w.sim.nextId++, x: from.x, y: from.y,
    vx: speed * cos(angle), vy: speed * sin(angle),
    radius, damage, life, owner, pierce, hits: [], crit, dead: false, nodeDamage,
  });
  w.events.push({ type: 'shoot', owner, x: from.x, y: from.y });
}

export function hostileShot(
  w: SimWorld, v: SimVirus, angle: number, speed: number, life: number,
): void {
  fireShot(w, v, angle, 'virus', speed, ENEMY.shotRadius, life,
    ENEMY.shotPulse * v.damageScale, 0, false, ENEMY.shotNode * v.damageScale);
}

function chain(w: SimWorld, shot: SimShot, origin: SimVirus): void {
  let points: number[] | undefined;
  let from = origin;
  for (let hop = 0; hop < w.sim.stats.chain; hop++) {
    const count = query(from.x, from.y, BONUS.chainRange, chainCandidates);
    let next: SimVirus | undefined;
    let best = Infinity;
    for (let j = 0; j < count; j++) {
      const v = w.viruses[chainCandidates[j]];
      if (!targetable(v) || shot.hits.includes(v.id)) continue;
      const d = distanceSq(from, v);
      if (d > square(BONUS.chainRange + v.radius)) continue;
      const edge = Math.sqrt(d) - v.radius;
      if (edge < best) {
        best = edge;
        next = v;
      }
    }
    if (!next) break;
    shot.hits.push(next.id);
    if (!points) points = [origin.x, origin.y];
    points.push(next.x, next.y);
    damageVirus(w, next, shot.damage * BONUS.chainDamage);
    from = next;
  }
  if (points) w.events.push({ type: 'chain', points });
}

function friendlyCollision(w: SimWorld, shot: SimShot): void {
  const count = query(shot.x, shot.y, shot.radius);
  for (let j = 0; j < count; j++) {
    const v = w.viruses[candidates[j]];
    if (!targetable(v) || shot.hits.includes(v.id) ||
        distanceSq(shot, v) > square(shot.radius + v.radius)) continue;
    shot.hits.push(v.id);
    damageVirus(w, v, shot.damage, shot.crit);
    if (shot.owner === 'turret' && w.sim.stats.chain) chain(w, shot, v);
    if (!shot.pierce) {
      shot.dead = true;
      return;
    }
    shot.pierce--;
    shot.damage *= BONUS.pierce;
  }
}

function hostileCollision(w: SimWorld, shot: SimShot): void {
  const p = w.pulse;
  if (p.alive && distanceSq(shot, p) <= square(shot.radius + PLAYER.radius)) {
    damagePulse(w, shot.damage);
    shot.dead = true;
    return;
  }
  for (let j = 0; j < w.nodes.length; j++) {
    const node = w.nodes[j];
    if (!node.powered || node.hijacked ||
        distanceSq(shot, node) > square(shot.radius + node.radius)) continue;
    damageNode(w, node, shot.nodeDamage);
    shot.dead = true;
    return;
  }
}

export function advanceShots(w: SimWorld): void {
  for (let i = 0; i < w.shots.length; i++) {
    const shot = w.shots[i];
    if (shot.dead) continue;
    shot.x += shot.vx * STEP;
    shot.y += shot.vy * STEP;
    shot.life = tick(shot.life);
    if (shot.owner === 'virus') hostileCollision(w, shot);
    else friendlyCollision(w, shot);
    if (!shot.life) shot.dead = true;
  }
}
