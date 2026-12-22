import { atan2, cos, sin, square } from './math';
import {
  DAILY, ENEMY, EPS, HYDRA, PLAYER, ROOTKIT, STEP, TAU, TROJAN, VIRUSES, tick,
} from './config';
import { distanceSq, moveToward } from './geometry';
import type { Point } from './geometry';
import { damageLink, damageNode, hijackNode, offlineNode, touchesLink } from './network';
import { damagePulse } from './pulse';
import { chance, int } from './rng';
import { hostileShot } from './shots';
import type { SimVirus, SimWorld } from './state';
import type { NetNode } from './types';
import { summon } from './waves';

function warning(w: SimWorld, v: SimVirus, duration: number): void {
  v.telegraph = EPS;
  w.events.push({ type: 'telegraph', kind: v.kind, x: v.x, y: v.y, duration });
}

function phaseEvent(w: SimWorld, v: SimVirus): void {
  w.events.push({ type: 'boss_phase', kind: v.kind, phase: v.phase });
}

function trojanTarget(w: SimWorld): Point {
  if (w.pulse.alive && chance(w.sim.rng, TROJAN.pulseChance)) return w.pulse;
  let count = 0;
  for (let i = 0; i < w.nodes.length; i++) {
    if (!w.nodes[i].offline && !w.nodes[i].hijacked) count++;
  }
  let selected = int(w.sim.rng, count);
  for (let i = 0; i < w.nodes.length; i++) {
    if (!w.nodes[i].offline && !w.nodes[i].hijacked && selected-- === 0) return w.nodes[i];
  }
  return w.nodes[0];
}

function endCharge(w: SimWorld, v: SimVirus): void {
  v.vx = v.vy = 0;
  v.charges++;
  if (v.charges < TROJAN.charges[v.phase]) {
    v.state = 'stalk';
    v.timer = TROJAN.between;
  } else {
    v.state = 'stun';
    v.timer = TROJAN.stun;
    v.charges = 0;
    summon(w, v, 'crawler', TROJAN.adds[v.phase], v.radius, ENEMY.spawn);
  }
}

function charge(w: SimWorld, v: SimVirus): void {
  const speed = TROJAN.speed * (w.mutator === 'overclock' ? DAILY.overclockSpeed : 1);
  v.vx = cos(v.telegraphAngle) * speed;
  v.vy = sin(v.telegraphAngle) * speed;
  v.x += v.vx * STEP;
  v.y += v.vy * STEP;
  const p = w.pulse;
  if (p.alive && !v.hits.includes(-1) &&
      distanceSq(p, v) <= square(v.radius + PLAYER.radius)) {
    v.hits.push(-1);
    damagePulse(w, VIRUSES.boss_trojan.contact * v.damageScale);
  }
  let coreHit = false;
  for (let i = 0; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (n.offline || n.hijacked || v.hits.includes(i) ||
        distanceSq(v, n) > square(v.radius + n.radius)) continue;
    v.hits.push(i);
    damageNode(w, n, (n.isCore ? TROJAN.core : TROJAN.node) * v.damageScale);
    if (n.isCore) coreHit = true;
  }
  for (let i = 0; i < w.links.length; i++) {
    const l = w.links[i];
    const key = w.nodes.length + l.id;
    if (v.hits.includes(key) || !touchesLink(w, v, l)) continue;
    v.hits.push(key);
    damageLink(w, l, TROJAN.link * v.damageScale);
  }
  v.timer = tick(v.timer);
  if (coreHit || !v.timer || v.x * v.x + v.y * v.y >= square(TROJAN.bound)) endCharge(w, v);
}

function trojan(w: SimWorld, v: SimVirus): void {
  // Phases never go back, even when a medic heals the boss over the threshold.
  const phase = v.phase || v.hp <= v.maxHp * TROJAN.threshold ? 1 : 0;
  if (!v.entered || phase !== v.phase) {
    v.entered = true;
    v.phase = phase;
    phaseEvent(w, v);
  }
  if (v.state === 'charge') {
    charge(w, v);
    return;
  }
  v.vx = v.vy = 0;
  v.timer = tick(v.timer);
  if (v.state === 'stun') {
    if (!v.timer) {
      v.state = 'stalk';
      v.timer = TROJAN.stalk;
    }
    return;
  }
  if (v.state === 'aim') {
    v.telegraph = Math.max(EPS, 1 - v.timer / v.shotTimer);
    if (!v.timer) {
      v.telegraph = 0;
      v.state = 'charge';
      v.timer = TROJAN.duration;
      v.hits.length = 0;
      v.angle = v.telegraphAngle;
    }
    return;
  }
  const radius = Math.sqrt(v.x * v.x + v.y * v.y);
  const retreat = TROJAN.retreat * (w.mutator === 'overclock' ? DAILY.overclockSpeed : 1);
  const speed = radius < TROJAN.near ? -retreat : radius > TROJAN.far ? v.speed : 0;
  moveToward(v, 0, 0, speed);
  v.x += v.vx * STEP;
  v.y += v.vy * STEP;
  if (!v.timer) {
    const target = trojanTarget(w);
    v.telegraphAngle = atan2(target.y - v.y, target.x - v.x);
    v.state = 'aim';
    v.timer = v.shotTimer = TROJAN.warning[v.phase];
    v.vx = v.vy = 0;
    warning(w, v, v.timer);
  }
}

function beamTarget(w: SimWorld, v: SimVirus): NetNode | undefined {
  let target: NetNode | undefined;
  let best = Infinity;
  for (let i = 1; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (!n.powered || n.hijacked) continue;
    const d = distanceSq(v, n);
    if (d < best) {
      best = d;
      target = n;
    }
  }
  return target;
}

function enterHydraPhase(w: SimWorld, v: SimVirus, phase: number): void {
  v.entered = true;
  v.phase = phase;
  v.state = 'quiet';
  v.timer = HYDRA.quiet;
  v.shotTimer = 0;
  v.telegraph = 0;
  v.direction = 1;
  phaseEvent(w, v);
  summon(w, v, 'swarm', HYDRA.adds, v.radius, ENEMY.spawn);
  const target = beamTarget(w, v);
  v.telegraphTarget = target?.id ?? -1;
  v.beam = target ? HYDRA.beam : 0;
  if (target) {
    v.telegraphAngle = atan2(target.y - v.y, target.x - v.x);
    warning(w, v, HYDRA.beam);
  }
}

function orbit(w: SimWorld, v: SimVirus, goal: number, angularSpeed: number): void {
  const radius = Math.sqrt(v.x * v.x + v.y * v.y);
  const radial = Math.max(-v.speed * STEP, Math.min(v.speed * STEP, goal - radius));
  const factor = w.mutator === 'overclock' ? DAILY.overclockSpeed : 1;
  const angle = atan2(v.y, v.x) + angularSpeed * STEP * factor;
  const x = cos(angle) * (radius + radial);
  const y = sin(angle) * (radius + radial);
  v.vx = (x - v.x) / STEP;
  v.vy = (y - v.y) / STEP;
  v.x = x;
  v.y = y;
  v.angle = angle;
}

function hydra(w: SimWorld, v: SimVirus): void {
  const ratio = v.hp / v.maxHp;
  const phase = ratio > HYDRA.thresholds[0] ? 0 : ratio > HYDRA.thresholds[1] ? 1 : 2;
  if (!v.entered) enterHydraPhase(w, v, 0);
  else if (!v.beam && phase > v.phase) enterHydraPhase(w, v, v.phase + 1);
  orbit(w, v, HYDRA.orbit[v.phase], HYDRA.angularSpeed[v.phase]);
  if (!v.bite) {
    for (let i = 1; i < w.nodes.length; i++) {
      const n = w.nodes[i];
      if (n.powered && !n.hijacked && distanceSq(n, v) <= square(v.radius + n.radius)) {
        damageNode(w, n, VIRUSES.boss_hydra.node * v.damageScale);
        v.bite = VIRUSES.boss_hydra.interval;
        break;
      }
    }
  }
  if (v.beam > 0) {
    const n = w.nodes[v.telegraphTarget];
    v.beam = tick(v.beam);
    v.telegraph = 1 - v.beam / HYDRA.beam;
    v.telegraphAngle = atan2(n.y - v.y, n.x - v.x);
    if (!v.beam) {
      if (!n.offline && !n.hijacked) offlineNode(w, n);
      v.telegraphTarget = -1;
      v.telegraph = 0;
    }
    return;
  }
  if (v.state === 'quiet') {
    const before = v.timer;
    v.timer = tick(v.timer);
    if (before > HYDRA.warning + EPS && v.timer <= HYDRA.warning + EPS) {
      v.telegraphAngle = v.rotation;
      warning(w, v, HYDRA.warning);
    }
    if (v.timer <= HYDRA.warning + EPS) {
      v.telegraph = Math.max(EPS, 1 - v.timer / HYDRA.warning);
    }
    if (v.timer) return;
    v.state = 'fire';
    v.timer = HYDRA.fire;
    v.shotTimer = 0;
    v.telegraph = 0;
  }
  if (v.shotTimer <= EPS) {
    const arms = HYDRA.arms[v.phase];
    for (let i = 0; i < arms; i++) {
      hostileShot(w, v, v.rotation + TAU * i / arms, HYDRA.speed, HYDRA.life);
    }
    v.shotTimer += HYDRA.interval;
  }
  v.shotTimer -= STEP;
  v.rotation += v.direction * HYDRA.rotation * STEP;
  v.timer = tick(v.timer);
  if (!v.timer) {
    v.state = 'quiet';
    v.timer = HYDRA.quiet;
    if (v.phase === 1) v.direction *= -1;
  }
}

function rootkitTarget(w: SimWorld, phase: number): NetNode | undefined {
  let count = 0;
  let taken = 0;
  for (let i = 1; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (n.hijacked) taken++;
    else if (n.powered && !n.offline) count++;
  }
  if (!count || taken >= ROOTKIT.cap[phase]) return undefined;
  let selected = int(w.sim.rng, count);
  for (let i = 1; i < w.nodes.length; i++) {
    const n = w.nodes[i];
    if (n.powered && !n.offline && !n.hijacked && selected-- === 0) return n;
  }
  return undefined;
}

function rootkit(w: SimWorld, v: SimVirus): void {
  const phase = v.phase || v.hp <= v.maxHp * ROOTKIT.threshold ? 1 : 0;
  if (!v.entered || v.phase !== phase) {
    v.entered = true;
    v.phase = phase;
    v.timer = Math.min(v.timer, ROOTKIT.interval[phase]);
    v.shotTimer = Math.min(v.shotTimer, ROOTKIT.shotInterval[phase]);
    phaseEvent(w, v);
  }
  orbit(w, v, ROOTKIT.orbit[phase], ROOTKIT.angularSpeed[phase]);
  v.timer = tick(v.timer);
  v.shotTimer = tick(v.shotTimer);
  if (v.beam) {
    const n = w.nodes[v.telegraphTarget];
    if (!n || n.offline || n.hijacked || !n.powered) {
      v.beam = 0;
      v.telegraphTarget = -1;
    } else {
      v.beam = tick(v.beam);
      v.telegraphAngle = atan2(n.y - v.y, n.x - v.x);
      if (!v.beam) {
        if (hijackNode(w, n, v.damageScale)) {
          summon(w, v, 'crawler', ROOTKIT.adds, v.radius, ENEMY.spawn);
        }
        v.telegraphTarget = -1;
      }
    }
  }
  if (!v.timer) {
    v.timer = ROOTKIT.interval[phase];
    const n = rootkitTarget(w, phase);
    if (n) {
      v.beam = ROOTKIT.beam;
      v.telegraphTarget = n.id;
      v.telegraphAngle = atan2(n.y - v.y, n.x - v.x);
      warning(w, v, ROOTKIT.beam);
    }
  }
  if (v.shotTimer <= ROOTKIT.warning + EPS && !v.ringWarning) {
    v.rotation = v.angle;
    v.ringWarning = EPS;
    w.events.push({
      type: 'telegraph', kind: v.kind, x: v.x, y: v.y, duration: ROOTKIT.warning,
    });
  }
  if (v.ringWarning) {
    v.ringWarning = Math.max(EPS, 1 - v.shotTimer / ROOTKIT.warning);
  }
  if (!v.shotTimer) {
    const count = ROOTKIT.shots[phase];
    for (let i = 0; i < count; i++) {
      hostileShot(w, v, v.rotation + TAU * i / count, ROOTKIT.speed, ROOTKIT.life);
    }
    v.shotTimer = ROOTKIT.shotInterval[phase];
    v.ringWarning = 0;
  }
  if (v.beam) {
    v.telegraph = Math.max(EPS, 1 - v.beam / ROOTKIT.beam);
  } else {
    v.telegraph = v.ringWarning;
    if (v.ringWarning) v.telegraphAngle = v.rotation;
  }
}

export function updateBoss(w: SimWorld, v: SimVirus): void {
  if (v.kind === 'boss_trojan') trojan(w, v);
  else if (v.kind === 'boss_hydra') hydra(w, v);
  else if (v.kind === 'boss_rootkit') rootkit(w, v);
}
