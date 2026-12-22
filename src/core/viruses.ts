import { atan2, sin, square } from './math';
import {
  BOMBER, ENEMY, EPS, FLASH_DECAY, isBoss, MEDIC, NET,
  PHANTOM, PLAYER, STEP, VIRUSES, tick,
} from './config';
import { updateBoss } from './bosses';
import { damageVirus, finishBomber, lightFuse } from './combat';
import { distance, distanceSq, moveToward, projection, segmentDistanceSq } from './geometry';
import type { Point } from './geometry';
import { candidates, query } from './grid';
import { damageLink, damageNode, insideFirewall, touchesLink } from './network';
import { damagePulse } from './pulse';
import { hostileShot } from './shots';
import type { SimLink, SimVirus, SimWorld } from './state';
import type { NetNode } from './types';

function separates(v: SimVirus): boolean {
  return !v.dead && !v.spawning && !v.phased && v.state !== 'fuse' && !isBoss(v.kind);
}

function separate(w: SimWorld): void {
  for (let i = 0; i < w.viruses.length; i++) {
    const a = w.viruses[i];
    if (!separates(a)) continue;
    const count = query(a.x, a.y, a.radius);
    for (let k = 0; k < count; k++) {
      const j = candidates[k];
      if (j <= i) continue;
      const b = w.viruses[j];
      if (!separates(b)) continue;
      const target = ENEMY.separation * (a.radius + b.radius);
      const d2 = distanceSq(a, b);
      if (d2 >= target * target) continue;
      const d = Math.sqrt(d2);
      const push = (target - d) / 2;
      const dx = d ? (a.x - b.x) * push / d : push;
      const dy = d ? (a.y - b.y) * push / d : 0;
      a.x += dx;
      a.y += dy;
      b.x -= dx;
      b.y -= dy;
    }
  }
}

function nearestLink(w: SimWorld, v: SimVirus): SimLink | undefined {
  let best = Infinity;
  let target: SimLink | undefined;
  for (let i = 0; i < w.links.length; i++) {
    const l = w.links[i];
    if (l.dead) continue;
    const d = segmentDistanceSq(v, w.nodes[l.a], w.nodes[l.b]);
    if (d < best) {
      target = l;
      best = d;
    }
  }
  return target;
}

function biteNode(w: SimWorld, v: SimVirus, node: NetNode): void {
  if (v.bite || node.hijacked || !node.powered) return;
  const spec = VIRUSES[v.kind];
  damageNode(w, node, (node.isCore ? spec.core : spec.node) * v.damageScale);
  v.bite = spec.interval;
}

function biteLink(w: SimWorld, v: SimVirus, link: SimLink): void {
  if (v.bite) return;
  const spec = VIRUSES[v.kind];
  damageLink(w, link, spec.link * v.damageScale);
  v.bite = spec.interval;
}

function walk(w: SimWorld, v: SimVirus, speed: number, goal?: Point): void {
  const core = w.nodes[0];
  const d2 = distanceSq(core, v);
  if (d2 <= square(core.radius + v.radius)) {
    v.vx = v.vy = 0;
    biteNode(w, v, core);
    return;
  }
  let blocked = false;
  for (let i = 1; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (!n.powered || n.hijacked || distanceSq(n, v) > square(n.radius + v.radius)) continue;
    biteNode(w, v, n);
    blocked = v.kind !== 'swarm';
    break;
  }
  if (VIRUSES[v.kind].link && d2 >= square(NET.fenceExclusion)) {
    for (let i = 0; i < w.links.length; i++) {
      const l = w.links[i];
      if (l.powered && touchesLink(w, v, l)) {
        blocked = true;
        biteLink(w, v, l);
        break;
      }
    }
  }
  const target = goal ?? core;
  moveToward(v, target.x, target.y, blocked ? speed * NET.fence : speed);
  if (v.kind === 'swarm') {
    const weave = sin(v.age * ENEMY.weave) * ENEMY.lateral;
    const vx = v.vx;
    v.vx -= v.vy * weave;
    v.vy += vx * weave;
  }
}

function worm(w: SimWorld, v: SimVirus, speed: number): void {
  const l = nearestLink(w, v);
  if (!l) {
    walk(w, v, speed);
    return;
  }
  if (touchesLink(w, v, l)) {
    v.vx = v.vy = 0;
    biteLink(w, v, l);
    return;
  }
  const a = w.nodes[l.a];
  const b = w.nodes[l.b];
  const t = projection(v, a, b);
  moveToward(v, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, speed);
}

function nearestNode(w: SimWorld, v: SimVirus): NetNode {
  let target = w.nodes[0];
  let best = distance(v, target) - target.radius;
  for (let i = 1; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (!n.powered || n.hijacked) continue;
    const edge = distance(v, n) - n.radius;
    if (edge < best) {
      best = edge;
      target = n;
    }
  }
  return target;
}

function shooterTarget(w: SimWorld, v: SimVirus): Point {
  if (w.pulse.alive && distanceSq(v, w.pulse) <= square(ENEMY.shooterTarget + PLAYER.radius)) {
    return w.pulse;
  }
  return nearestNode(w, v);
}

function shooter(w: SimWorld, v: SimVirus, speed: number): void {
  const target = shooterTarget(w, v);
  const radius = target === w.pulse ? PLAYER.radius : (target as NetNode).radius;
  const d = distance(v, target) - radius;
  const velocity = d < ENEMY.retreat ? -speed * ENEMY.retreatFactor : d > ENEMY.hold ? speed : 0;
  moveToward(v, target.x, target.y, velocity);
  v.shotTimer = tick(v.shotTimer);
  if (v.state === 'aim') {
    v.timer = tick(v.timer);
    v.telegraph = 1 - v.timer / ENEMY.warning;
    if (!v.timer) {
      hostileShot(w, v, v.telegraphAngle, ENEMY.shotSpeed, ENEMY.shotLife);
      v.state = 'idle';
      v.telegraph = 0;
    }
  } else if (!v.shotTimer && d <= ENEMY.shotRange) {
    v.state = 'aim';
    v.timer = ENEMY.warning;
    v.shotTimer = ENEMY.shotInterval;
    v.telegraphAngle = atan2(target.y - v.y, target.x - v.x);
    v.telegraph = EPS;
    w.events.push({
      type: 'telegraph', kind: v.kind, x: v.x, y: v.y, duration: ENEMY.warning,
    });
  }
}

function revealed(w: SimWorld, v: SimVirus): boolean {
  if (w.pulse.alive && distanceSq(w.pulse, v) <= square(PHANTOM.reveal)) return true;
  if (insideFirewall(w, v)) return true;
  for (let i = 0; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (n.powered && !n.hijacked && distanceSq(n, v) <= square(n.radius + v.radius)) return true;
  }
  for (let i = 0; i < w.links.length; i++) {
    const l = w.links[i];
    if (l.powered && touchesLink(w, v, l)) return true;
  }
  return false;
}

function updatePhantom(w: SimWorld, v: SimVirus): void {
  if (revealed(w, v)) {
    v.timer = PHANTOM.linger;
    v.phased = false;
  } else {
    v.timer = tick(v.timer);
    v.phased = !v.timer;
  }
}

function medic(w: SimWorld, v: SimVirus, speed: number, burning: boolean): void {
  let nearest: SimVirus | undefined;
  let best = Infinity;
  v.timer = tick(v.timer);
  const heal = !v.timer && !burning;
  const amount = MEDIC.heal * v.hpScale;
  for (let i = 0; i < w.viruses.length; i++) {
    const other = w.viruses[i];
    if (other === v || other.dead || other.spawning || other.state === 'fuse') continue;
    const d = distanceSq(v, other);
    const boss = isBoss(other.kind);
    if (heal && d <= square(MEDIC.radius)) {
      other.hp = Math.min(other.maxHp, other.hp + amount * (boss ? MEDIC.bossFactor : 1));
    }
    if (!boss && other.kind !== 'medic' && d < best) {
      nearest = other;
      best = d;
    }
  }
  if (heal) {
    v.timer = MEDIC.interval;
    w.events.push({ type: 'heal', x: v.x, y: v.y, radius: MEDIC.radius });
  }
  walk(w, v, nearest && best <= square(MEDIC.follow) ? 0 : speed, nearest);
}

function explode(w: SimWorld, v: SimVirus): void {
  const radius = BOMBER.radius;
  const damage = BOMBER.damage * v.damageScale;
  finishBomber(w, v);
  w.events.push({ type: 'explosion', x: v.x, y: v.y, radius });
  if (w.pulse.alive && distanceSq(v, w.pulse) <= square(radius + PLAYER.radius)) {
    damagePulse(w, damage);
  }
  for (let i = 0; i < w.links.length; i++) {
    const l = w.links[i];
    if (!l.dead && segmentDistanceSq(v, w.nodes[l.a], w.nodes[l.b]) <=
        square(radius + NET.linkWidth)) damageLink(w, l, damage);
  }
  for (let i = 0; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (!n.offline && distanceSq(v, n) <= square(radius + n.radius)) damageNode(w, n, damage);
  }
  for (let i = 0; i < w.viruses.length; i++) {
    const other = w.viruses[i];
    if (other === v || other.dead || other.spawning || other.state === 'fuse' ||
        distanceSq(v, other) > square(radius + other.radius)) continue;
    if (other.kind === 'bomber') lightFuse(w, other, true);
    else damageVirus(w, other, BOMBER.virusDamage);
  }
}

function bomber(w: SimWorld, v: SimVirus, speed: number): void {
  const n = nearestNode(w, v);
  const threshold = n.radius + BOMBER.trigger;
  if (distanceSq(n, v) <= square(threshold)) {
    lightFuse(w, v, false);
    return;
  }
  moveToward(v, n.x, n.y, speed);
}

export function advanceViruses(w: SimWorld): void {
  if (w.sim.steps % ENEMY.separationPeriod === 0) separate(w);
  for (let i = 0; i < w.viruses.length; i++) {
    const v = w.viruses[i];
    if (v.dead) continue;
    v.age += STEP;
    v.hitFlash = Math.max(0, v.hitFlash - FLASH_DECAY);
    if (v.spawning > 0) {
      v.spawning = tick(v.spawning);
      if (!v.spawning && v.kind === 'phantom') updatePhantom(w, v);
      continue;
    }
    if (v.state === 'fuse') {
      if (v.fuseStep !== w.sim.steps) {
        v.timer = tick(v.timer);
        v.telegraph = Math.max(EPS, 1 - v.timer / BOMBER.fuse);
        if (!v.timer) explode(w, v);
      }
      continue;
    }
    v.bite = tick(v.bite);
    v.zap = tick(v.zap);
    v.burnTimer = tick(v.burnTimer);
    const charging = v.kind === 'boss_trojan' && v.state === 'charge';
    if (isBoss(v.kind)) {
      updateBoss(w, v);
    } else {
      const burning = insideFirewall(w, v);
      const speed = v.speed * (burning ? NET.slow : 1);
      if (v.kind === 'worm') worm(w, v, speed);
      else if (v.kind === 'shooter') shooter(w, v, speed);
      else if (v.kind === 'medic') medic(w, v, speed, burning);
      else if (v.kind === 'bomber') bomber(w, v, speed);
      else walk(w, v, speed);
      v.x += v.vx * STEP;
      v.y += v.vy * STEP;
      if (v.vx || v.vy) v.angle = atan2(v.vy, v.vx);
      if (v.kind === 'phantom') updatePhantom(w, v);
      if (v.kind === 'bomber' && v.telegraph > 0) continue;
    }
    if (!charging && w.pulse.alive &&
        distanceSq(v, w.pulse) <= square(v.radius + PLAYER.radius)) {
      damagePulse(w, VIRUSES[v.kind].contact * v.damageScale);
    }
  }
}
