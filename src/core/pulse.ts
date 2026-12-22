import { atan2, cos, sin, square } from './math';
import { BONUS, EPS, PLAYER, STEP, tick } from './config';
import { damageVirus, targetable } from './combat';
import { distanceSq, leadAngle } from './geometry';
import { snapTether, updateTether } from './network';
import { chance } from './rng';
import { fireShot, nearestVirus } from './shots';
import type { SimWorld } from './state';
import type { InputFrame } from './types';

const drag = PLAYER.dragStep;
const velocityGain = (1 - drag) / PLAYER.drag;

export function damagePulse(w: SimWorld, amount: number): void {
  const p = w.pulse;
  if (!p.alive || p.invuln > 0 || amount <= 0) return;
  p.hp = Math.max(0, p.hp - amount);
  p.invuln = PLAYER.hitInvuln;
  w.sim.pulseDelay = PLAYER.regenDelay;
  w.events.push({ type: 'pulse_hit', amount });
  if (p.hp > 0) return;
  p.alive = false;
  p.respawn = PLAYER.respawn;
  p.vx = p.vy = p.dashTime = 0;
  w.combo = w.comboTimer = 0;
  snapTether(w);
  w.events.push({ type: 'pulse_died', x: p.x, y: p.y });
}

function dashDamage(w: SimWorld, ending: boolean): void {
  const p = w.pulse;
  const s = w.sim;
  for (let i = 0; i < w.viruses.length; i++) {
    const v = w.viruses[i];
    if (v.dead || v.spawning || v.state === 'fuse') continue;
    const d = distanceSq(p, v);
    if (d <= square(v.radius + PLAYER.dashReach) && !s.dashHits.includes(v.id)) {
      s.dashHits.push(v.id);
      damageVirus(w, v, PLAYER.dashDamage);
    }
    if (ending && s.stats.shockDamage && targetable(v) &&
        d <= square(v.radius + s.stats.shockRadius)) {
      damageVirus(w, v, s.stats.shockDamage);
    }
  }
}

export function movePulse(w: SimWorld, input: InputFrame): void {
  const p = w.pulse;
  const s = w.sim;
  p.dashCooldown = tick(p.dashCooldown);
  p.invuln = tick(p.invuln);
  if (!p.alive) {
    p.respawn = tick(p.respawn);
    if (p.respawn) return;
    p.alive = true;
    p.hp = p.maxHp;
    p.x = 0;
    p.y = PLAYER.spawnY;
    p.invuln = PLAYER.respawnInvuln;
    w.events.push({ type: 'pulse_respawned' });
  }
  const moving = input.moveX !== 0 || input.moveY !== 0;
  if (moving && !p.dashTime) p.angle = atan2(input.moveY, input.moveX);
  if (input.dash && !p.dashCooldown && !p.dashTime) {
    p.dashTime = PLAYER.dashDuration;
    p.dashCooldown = p.dashCooldownMax;
    p.invuln = Math.max(p.invuln, PLAYER.dashInvuln);
    s.dashAngle = p.angle;
    s.dashHits.length = 0;
    w.events.push({ type: 'dash', x: p.x, y: p.y, angle: p.angle });
    dashDamage(w, false);
  }
  const dashing = p.dashTime > 0;
  if (dashing) {
    p.vx = cos(s.dashAngle) * PLAYER.dashSpeed;
    p.vy = sin(s.dashAngle) * PLAYER.dashSpeed;
    p.dashTime = tick(p.dashTime);
  } else {
    p.vx = p.vx * drag + input.moveX * s.stats.acceleration * velocityGain;
    p.vy = p.vy * drag + input.moveY * s.stats.acceleration * velocityGain;
  }
  p.x += p.vx * STEP;
  p.y += p.vy * STEP;
  const r2 = p.x * p.x + p.y * p.y;
  if (r2 > square(PLAYER.bound)) {
    const scale = PLAYER.bound / Math.sqrt(r2);
    p.x *= scale;
    p.y *= scale;
  }
  if (dashing) {
    dashDamage(w, !p.dashTime);
    if (!p.dashTime) p.vx = p.vy = 0;
  }
  updateTether(w);
}

export function autoFire(w: SimWorld): void {
  const p = w.pulse;
  const s = w.sim;
  s.fireTimer = Math.max(-STEP, s.fireTimer - STEP);
  if (!p.alive || s.fireTimer > EPS) return;
  const target = nearestVirus(w, p, PLAYER.range);
  if (!target) {
    s.fireTimer = 0;
    return;
  }
  const angle = leadAngle(p, target, PLAYER.shotSpeed);
  if (!p.dashTime && p.vx * p.vx + p.vy * p.vy < 1) p.angle = angle;
  const count = s.stats.shots;
  for (let i = 0; i < count; i++) {
    const crit = chance(s.rng, PLAYER.critChance);
    const damage = s.stats.damage * (crit ? PLAYER.critFactor : 1);
    fireShot(w, p, angle + (i - (count - 1) / 2) * BONUS.spread,
      'pulse', PLAYER.shotSpeed, PLAYER.shotRadius, PLAYER.shotLife,
      damage, s.stats.pierce, crit);
  }
  s.fireTimer += s.stats.interval;
}

export function regeneratePulse(w: SimWorld): void {
  const p = w.pulse;
  w.sim.pulseDelay = tick(w.sim.pulseDelay);
  if (p.alive && !w.sim.pulseDelay) p.hp = Math.min(p.maxHp, p.hp + PLAYER.regen * STEP);
}
