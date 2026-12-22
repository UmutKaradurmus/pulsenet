import { BOMBER, ENEMY, EPS, LOOT, NET, POWER, STEP, TROJAN, VIRUSES, tick } from './config';
import { chance } from './rng';
import type { SimVirus, SimWorld } from './state';
import { summon } from './waves';
import { reclaimNode } from './network';

export function comboMultiplier(combo: number): number {
  return 1 + Math.min(LOOT.comboCap, Math.max(0, combo)) * LOOT.comboStep;
}

export function addCharge(w: SimWorld, amount: number): void {
  const previous = w.overload;
  w.overload = Math.min(1, previous + amount);
  if (previous < 1 && w.overload === 1) w.events.push({ type: 'overload_ready' });
}

export function awardWave(w: SimWorld): void {
  const index = w.wave.index;
  const bonus = LOOT.waveBonus * index;
  w.score += bonus;
  w.events.push({ type: 'wave_cleared', index, bonus });
}

export function targetable(v: SimVirus): boolean {
  return !v.dead && !v.spawning && !v.phased && v.state !== 'fuse';
}

export function lightFuse(w: SimWorld, v: SimVirus, reward: boolean): void {
  if (v.kind !== 'bomber' || v.dead || v.spawning || v.state === 'fuse') return;
  v.state = 'fuse';
  v.timer = BOMBER.fuse;
  v.fuseStep = w.sim.steps;
  v.fuseReward = reward;
  v.vx = v.vy = 0;
  v.telegraph = EPS;
  if (reward) v.hp = 0;
  w.events.push({
    type: 'telegraph', kind: v.kind, x: v.x, y: v.y, duration: BOMBER.fuse,
  });
}

function kill(w: SimWorld, v: SimVirus): void {
  v.dead = true;
  v.hp = 0;
  const spec = VIRUSES[v.kind];
  w.kills++;
  w.combo++;
  w.bestCombo = Math.max(w.bestCombo, w.combo);
  w.comboTimer = LOOT.comboTime;
  const score = Math.round(spec.score * (v.elite ? ENEMY.eliteScore : 1) * comboMultiplier(w.combo));
  w.score += score;
  w.events.push({
    type: 'virus_killed', kind: v.kind, elite: v.elite,
    x: v.x, y: v.y, radius: v.radius, score,
  });
  addCharge(w, spec.charge * (v.elite ? ENEMY.eliteCharge : 1) * w.sim.stats.charge);
  if (v.kind === 'boss_hydra') w.sim.hydraKilled = true;
  if (v.kind === 'boss_rootkit') {
    for (let i = 1; i < w.nodes.length; i++) {
      if (w.nodes[i].hijacked) reclaimNode(w, w.nodes[i], false);
    }
  }
  if (v.kind === 'splitter') {
    summon(w, v, 'swarm', ENEMY.children, ENEMY.childRange, ENEMY.childSpawn);
  }
  if (spec.bits && (v.kind !== 'swarm' || w.mutator === 'swarm' ||
      chance(w.sim.rng, LOOT.swarmChance))) {
    w.bits.push({
      id: w.sim.nextId++, x: v.x, y: v.y, vx: 0, vy: 0,
      value: spec.bits * (v.elite ? ENEMY.eliteBits : 1),
      life: LOOT.life, homing: false,
    });
  }
}

export function finishBomber(w: SimWorld, v: SimVirus): void {
  if (v.dead || v.kind !== 'bomber' || v.state !== 'fuse') return;
  if (v.fuseReward) kill(w, v);
  else {
    v.hp = 0;
    v.dead = true;
  }
}

export function damageVirus(
  w: SimWorld, v: SimVirus, amount: number, crit = false, continuous = false,
): void {
  if (v.dead || v.spawning > 0 || v.state === 'fuse' || amount <= 0) return;
  if (!continuous && v.kind === 'tank') amount = Math.max(ENEMY.minHit, amount - ENEMY.armour);
  if (v.kind === 'boss_trojan' && v.state === 'stun') amount *= TROJAN.vulnerability;
  v.hp -= amount;
  v.hitFlash = continuous ? Math.max(v.hitFlash, ENEMY.burnFlash) : 1;
  if (continuous) {
    v.burnAmount += amount;
    if (v.burnTimer === 0 || v.hp <= 0) {
      w.events.push({ type: 'hit', x: v.x, y: v.y, amount: v.burnAmount, crit: false });
      v.burnAmount = 0;
      v.burnTimer = NET.zapInterval;
    }
  } else {
    w.events.push({ type: 'hit', x: v.x, y: v.y, amount, crit });
  }
  if (v.hp <= 0) {
    if (v.kind === 'bomber') lightFuse(w, v, true);
    else kill(w, v);
  }
}

export function decayCombo(w: SimWorld): void {
  w.comboTimer = tick(w.comboTimer);
  if (!w.comboTimer) w.combo = 0;
  addCharge(w, POWER.passive * STEP);
}

export function compact(w: SimWorld): void {
  let n = 0;
  for (let i = 0; i < w.viruses.length; i++) {
    const v = w.viruses[i];
    if (!v.dead) w.viruses[n++] = v;
  }
  w.viruses.length = n;
  n = 0;
  for (let i = 0; i < w.shots.length; i++) {
    const shot = w.shots[i];
    if (!shot.dead) w.shots[n++] = shot;
  }
  w.shots.length = n;
  n = 0;
  for (let i = 0; i < w.links.length; i++) {
    const link = w.links[i];
    if (!link.dead) w.links[n++] = link;
  }
  w.links.length = n;
}
